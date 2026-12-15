/*
 * Robot borra-pizarras - Rutina de BORRADO ZIGZAG (reconstruido desde ESP32)
 * --------------------------------------------------------------------------
 * Reconstruido a partir del firmware almacenado en el ESP32 (compilado el
 * 2026-12-05 con arduino-esp32 3.3.12).
 *
 * Hardware:
 *   - ESP32 DevKit (30 pines)
 *   - 2x TMC5160T Pro por SW_SPI (Driver 1 = eje X, Driver 2 = eje Y)
 *   - 2x NEMA 17, 1.5 A, VM = 24 V
 *   - Solenoide 12 V por modulo rele en GPIO 32 (activo en LOW)
 *   - 4 finales de carrera con INPUT_PULLUP (activos en LOW):
 *       X_MIN = D25, X_MAX = D26, Y_MIN = D14, Y_MAX = D13
 *
 * Librerias: TMCStepper (teemuatlut) y AccelStepper (Mike McCauley)
 */

#include <TMCStepper.h>
#include <AccelStepper.h>

// ---------------- Pines ----------------
#define PIN_MOSI  2
#define PIN_SCK   4
#define PIN_MISO  23

#define PIN_CS1   17   // Driver 1 (X)
#define PIN_STP1  5
#define PIN_DIR1  18

#define PIN_CS2   22   // Driver 2 (Y)
#define PIN_STP2  19
#define PIN_DIR2  21

#define PIN_SOLENOIDE     32  // Rele activo en LOW (LOW = abajo/borrando, HIGH = arriba/reposo)
#define SOLENOIDE_ABAJO   LOW
#define SOLENOIDE_ARRIBA  HIGH

// Finales de carrera (INPUT_PULLUP, activo en LOW)
#define PIN_X_MIN     25
#define PIN_X_MAX     26
#define PIN_Y_MIN     14
#define PIN_Y_MAX     13
#define FINAL_ACTIVO  LOW

struct FinalCarrera {
  uint8_t pin;
  const char *nombre;
};

const FinalCarrera FINALES[] = {
  { PIN_X_MIN, "X_MIN (D25)" },
  { PIN_X_MAX, "X_MAX (D26)" },
  { PIN_Y_MIN, "Y_MIN (D14)" },
  { PIN_Y_MAX, "Y_MAX (D13)" },
};

// ---------------- Parametros del driver ----------------
#define R_SENSE        0.075f
#define CORRIENTE_MA   400
#define MICROPASOS     32

// ---------------- Mecanica ----------------
// Correa GT2 + polea de 20 dientes = 40 mm/vuelta -> 160 pasos/mm a 32 micropasos
#define MM_POR_VUELTA  40.0f
const float PASOS_POR_MM = (200.0f * MICROPASOS) / MM_POR_VUELTA;  // 160.0 pasos/mm

#define VELOCIDAD_MM_S     50.0f   // 8000 pasos/s
#define ACELERACION_MM_S2  150.0f  // 24000 pasos/s^2

#define INVERTIR_X false
#define INVERTIR_Y false

// ---------------- Rutina ----------------
#define ESPERA_INICIAL_S     10
#define VAIVEN_MM            5.0f
#define SOLENOIDE_PAUSA_MS   250

#define ANCHO_BORRADO_MM     200.0f
#define ALTO_BORRADO_MM      100.0f
#define PASO_BORRADO_MM      20.0f

// ---------------- Objetos ----------------
TMC5160Stepper driverX(PIN_CS1, R_SENSE, PIN_MOSI, PIN_MISO, PIN_SCK);
TMC5160Stepper driverY(PIN_CS2, R_SENSE, PIN_MOSI, PIN_MISO, PIN_SCK);

// Pausa minima en CS para cumplir t_CSH (>=177 ns) del TMC5160 en ESP32 a 240 MHz
void TMC2130Stepper::switchCSpin(bool state) {
  digitalWrite(_pinCS, state);
  delayMicroseconds(2);
}

AccelStepper motorX(AccelStepper::DRIVER, PIN_STP1, PIN_DIR1);
AccelStepper motorY(AccelStepper::DRIVER, PIN_STP2, PIN_DIR2);

volatile bool paroPorFinal = false;

// ---------------- Solenoide ----------------
void solenoide(bool abajo) {
  digitalWrite(PIN_SOLENOIDE, abajo ? SOLENOIDE_ABAJO : SOLENOIDE_ARRIBA);
  Serial.println(abajo ? "[Solenoide] ABAJO (borrando)" : "[Solenoide] ARRIBA (reposo)");
  delay(SOLENOIDE_PAUSA_MS);
}

void inicializarSolenoide() {
  digitalWrite(PIN_SOLENOIDE, SOLENOIDE_ARRIBA);  // Evita pulso espurio al configurar OUTPUT
  pinMode(PIN_SOLENOIDE, OUTPUT);
  digitalWrite(PIN_SOLENOIDE, SOLENOIDE_ARRIBA);
}

// ---------------- Finales de carrera ----------------
void inicializarFinales() {
  for (size_t i = 0; i < sizeof(FINALES) / sizeof(FINALES[0]); i++) {
    pinMode(FINALES[i].pin, INPUT_PULLUP);
  }
}

void imprimirFinales() {
  Serial.print("Estado finales de carrera -> ");
  for (size_t i = 0; i < sizeof(FINALES) / sizeof(FINALES[0]); i++) {
    int v = digitalRead(FINALES[i].pin);
    Serial.printf("%s=%s  ", FINALES[i].nombre, (v == HIGH) ? "HIGH" : "LOW");
  }
  Serial.printf("(activo=%s)\n", (FINAL_ACTIVO == LOW) ? "LOW" : "HIGH");
}

const char *leerFinalActivado() {
  for (size_t i = 0; i < sizeof(FINALES) / sizeof(FINALES[0]); i++) {
    uint8_t pin = FINALES[i].pin;
    // Triple lectura para filtrar ruido electromagnetico
    if (digitalRead(pin) == FINAL_ACTIVO &&
        digitalRead(pin) == FINAL_ACTIVO &&
        digitalRead(pin) == FINAL_ACTIVO) {
      return FINALES[i].nombre;
    }
  }
  return nullptr;
}

void motoresOn(bool on) {
  driverX.toff(on ? 4 : 0);
  driverY.toff(on ? 4 : 0);
}

void disparoFinalCarrera(const char *nombre) {
  digitalWrite(PIN_SOLENOIDE, SOLENOIDE_ARRIBA);  // Levanta solenoide de inmediato
  motoresOn(false);
  motorX.setCurrentPosition(motorX.currentPosition());
  motorY.setCurrentPosition(motorY.currentPosition());
  paroPorFinal = true;
  Serial.printf("\n!!! PARO POR FINAL DE CARRERA: %s -> solenoide arriba y motores sin corriente.\n",
                nombre);
}

bool revisarFinales() {
  if (paroPorFinal) return true;
  const char *nombre = leerFinalActivado();
  if (nombre != nullptr) {
    disparoFinalCarrera(nombre);
    return true;
  }
  return false;
}

// ---------------- Drivers ----------------
void configurarDriver(TMC5160Stepper &d) {
  d.begin();
  d.toff(4);
  d.blank_time(24);
  d.rms_current(CORRIENTE_MA);
  d.microsteps(MICROPASOS);
  d.intpol(true);
  d.TPOWERDOWN(10);
  d.iholddelay(6);
  d.en_pwm_mode(true);
  d.pwm_autoscale(true);
  d.pwm_autograd(true);
}

bool comprobarDriver(TMC5160Stepper &d, const char *nombre) {
  uint8_t r = d.test_connection();
  uint8_t ver = d.version();
  Serial.printf("[%s] ", nombre);
  if (r == 0 && ver == 0x30) {
    Serial.printf("OK  version=0x%02X  corriente=%u mA\n", ver, d.rms_current());
    return true;
  }
  if (r == 1 || ver == 0xFF) Serial.printf("ERROR: lee 0xFF (ver=0x%02X) -> revisar MISO, CS o VIO (3.3V)\n", ver);
  else if (r == 2 || ver == 0x00) Serial.printf("ERROR: lee 0 (ver=0x%02X) -> revisar VM (24V), VIO (3.3V) y GND comun\n", ver);
  else Serial.printf("ERROR: respuesta invalida (r=%u, ver=0x%02X, esperada 0x30)\n", r, ver);
  return false;
}

bool prepararDrivers() {
  bool ok = false;
  unsigned long fin = millis() + ESPERA_INICIAL_S * 1000UL;
  while (millis() < fin) {
    if (!ok) {
      configurarDriver(driverX);
      configurarDriver(driverY);
      bool okX = comprobarDriver(driverX, "Driver 1 / X");
      bool okY = comprobarDriver(driverY, "Driver 2 / Y");
      ok = okX && okY;
      if (ok) motoresOn(false);
    }
    Serial.printf("Arranque en %lu s...\n", (fin - millis() + 999) / 1000);
    delay(1000);
  }
  if (ok) {
    configurarDriver(driverX);
    configurarDriver(driverY);
    ok = comprobarDriver(driverX, "Driver 1 / X") && comprobarDriver(driverY, "Driver 2 / Y");
  }
  return ok;
}

// ---------------- Movimiento ----------------
long mm2pasos(float mm) { return lroundf(mm * PASOS_POR_MM); }

bool moverA(float x_mm, float y_mm) {
  if (revisarFinales()) return false;
  Serial.printf("  -> (%.1f, %.1f) mm\n", x_mm, y_mm);
  motorX.moveTo(mm2pasos(x_mm));
  motorY.moveTo(mm2pasos(y_mm));
  while (motorX.distanceToGo() != 0 || motorY.distanceToGo() != 0) {
    if (revisarFinales()) return false;
    motorX.run();
    motorY.run();
  }
  delay(150);
  return !revisarFinales();
}

void avisoInicio() {
  Serial.println("\n=== Aviso: vaiven X y Y (solenoide arriba) ===");
  solenoide(false);
  for (int i = 0; i < 2 && !paroPorFinal; i++) {
    if (!moverA(VAIVEN_MM, 0)) return;
    if (!moverA(0, 0)) return;
  }
  for (int i = 0; i < 2 && !paroPorFinal; i++) {
    if (!moverA(0, VAIVEN_MM)) return;
    if (!moverA(0, 0)) return;
  }
  if (!paroPorFinal) delay(800);
}

void rutinaBorradoZigzag() {
  if (paroPorFinal) return;
  const float ancho = ANCHO_BORRADO_MM;
  const float alto  = ALTO_BORRADO_MM;
  const float paso  = PASO_BORRADO_MM;
  Serial.printf("\n=== Rutina BORRADO ZIGZAG (%.0f x %.0f mm, paso %.0f mm) ===\n", ancho, alto, paso);
  if (!moverA(0, 0)) return;

  solenoide(true);
  bool derecha = true;
  for (float y = 0; y <= alto && !paroPorFinal; y += paso) {
    if (!moverA(derecha ? 0 : ancho, y)) break;
    if (!moverA(derecha ? ancho : 0, y)) break;
    derecha = !derecha;
  }
  solenoide(false);
  if (!paroPorFinal) moverA(0, 0);
}

// ---------------- Setup / Loop ----------------
void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.println("\nRobot borra-pizarras - Rutina de BORRADO ZIGZAG");

  inicializarSolenoide();
  pinMode(PIN_CS1, OUTPUT); digitalWrite(PIN_CS1, HIGH);
  pinMode(PIN_CS2, OUTPUT); digitalWrite(PIN_CS2, HIGH);
  inicializarFinales();
  imprimirFinales();

  const float vmax = VELOCIDAD_MM_S * PASOS_POR_MM;
  const float acc  = ACELERACION_MM_S2 * PASOS_POR_MM;
  motorX.setMaxSpeed(vmax); motorX.setAcceleration(acc);
  motorY.setMaxSpeed(vmax); motorY.setAcceleration(acc);
  motorX.setPinsInverted(INVERTIR_X, false, false);
  motorY.setPinsInverted(INVERTIR_Y, false, false);
  motorX.setMinPulseWidth(2);
  motorY.setMinPulseWidth(2);
  motorX.setCurrentPosition(0);
  motorY.setCurrentPosition(0);

  if (!prepararDrivers()) {
    solenoide(false);
    motoresOn(false);
    Serial.println("Drivers sin respuesta: NO se movera. Revisar conexiones y reiniciar.");
    while (true) delay(1000);
  }

  if (revisarFinales()) {
    Serial.println("Un final de carrera ya esta activado al iniciar. Sistema detenido.");
    while (true) delay(1000);
  }

  avisoInicio();
  rutinaBorradoZigzag();

  solenoide(false);
  motoresOn(false);
  Serial.println(paroPorFinal
                 ? "\nSistema detenido por final de carrera. Reiniciar para volver a probar."
                 : "\nBorrado en zigzag terminado. Solenoide arriba y motores sin corriente.");
}

void loop() {}
