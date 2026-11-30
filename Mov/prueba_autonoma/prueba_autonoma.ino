/*
 * Robot borra-pizarras - Prueba AUTONOMA de movimiento (sin computadora)
 * -----------------------------------------------------------------------
 * Igual que prueba_movimiento, pero arranca solo al encender: no necesita
 * el Monitor Serie ni el cable USB.
 *
 * Hardware, pines y configuracion de drivers: los mismos que prueba_movimiento.
 *   - ESP32 DevKit (30 pines)
 *   - 2x TMC5160T Pro V1.0 por SPI (Driver 1 = eje X, Driver 2 = eje Y)
 *   - 2x NEMA 17, 1.5 A, VM = 24 V
 *
 * Librerias: TMCStepper (teemuatlut) y AccelStepper (Mike McCauley)
 *
 * Secuencia al encender:
 *   1. Espera ESPERA_INICIAL_S segundos para que te alejes del robot.
 *      Mientras tanto intenta configurar los drivers por SPI.
 *   2. Si algun driver no responde, NO se mueve (motores sin corriente).
 *   3. Aviso: pequeno vaiven de 5 mm en X y despues en Y.
 *   4. Rutina CUADRADO (100 x 100 mm), pausa y rutina ZIGZAG (200 x 100 mm).
 *   5. Vuelve al origen y apaga la corriente de los motores. Ya no se mueve
 *      hasta volver a encender o pulsar EN/RST del ESP32.
 *
 * El origen (0,0) es donde esta el carro al encender. Todavia NO se leen los
 * finales de carrera: antes de encender, dejar al menos 25 cm libres en +X
 * y 15 cm libres en +Y.
 *
 * PARO DE EMERGENCIA: cortar la alimentacion de 24 V.
 *
 * Si conectas USB, el Monitor Serie (115200) muestra lo que va haciendo.
 */

#include <TMCStepper.h>
#include <AccelStepper.h>

// ---------------- Pines (segun esquema) ----------------
#define PIN_MOSI  2
#define PIN_SCK   4
#define PIN_MISO  23

#define PIN_CS1   17   // Driver 1 (X)
#define PIN_STP1  5
#define PIN_DIR1  18

#define PIN_CS2   22   // Driver 2 (Y)
#define PIN_STP2  19
#define PIN_DIR2  21

// ---------------- Parametros del driver ----------------
#define R_SENSE        0.075f
#define CORRIENTE_MA   400    // 400 mA estable sin capacitores en VM; subir a 800-1000 mA con 100 uF en VM
#define MICROPASOS     16

// ---------------- Mecanica ----------------
// Supuesto: correa GT2 + polea de 20 dientes = 40 mm/vuelta -> 80 pasos/mm
#define MM_POR_VUELTA  40.0f
const float PASOS_POR_MM = (200.0f * MICROPASOS) / MM_POR_VUELTA;

#define VELOCIDAD_MM_S     30.0f
#define ACELERACION_MM_S2  100.0f

#define INVERTIR_X false
#define INVERTIR_Y false

// ---------------- Prueba autonoma ----------------
#define ESPERA_INICIAL_S   10     // segundos antes de empezar a moverse
#define PAUSA_RUTINAS_MS   2000   // pausa entre cuadrado y zigzag
#define VAIVEN_MM          5.0f   // amplitud del movimiento de aviso
#define REPETIR            false  // true = repetir la secuencia sin fin

// ---------------- Objetos ----------------
// SPI por software (SW_SPI): mas lento y estable en ESP32 a 240 MHz
TMC5160Stepper driverX(PIN_CS1, R_SENSE, PIN_MOSI, PIN_MISO, PIN_SCK);
TMC5160Stepper driverY(PIN_CS2, R_SENSE, PIN_MOSI, PIN_MISO, PIN_SCK);

// Pausa minima en CS para cumplir t_CSH (>=177 ns) del TMC5160 en ESP32 a 240 MHz
void TMC2130Stepper::switchCSpin(bool state) {
  digitalWrite(_pinCS, state);
  delayMicroseconds(2);
}

AccelStepper motorX(AccelStepper::DRIVER, PIN_STP1, PIN_DIR1);
AccelStepper motorY(AccelStepper::DRIVER, PIN_STP2, PIN_DIR2);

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

void motoresOn(bool on) {
  driverX.toff(on ? 4 : 0);
  driverY.toff(on ? 4 : 0);
}

void diagnosticarDriver(TMC5160Stepper &d, const char *nombre, int pinStp, int pinDir, bool probarPines) {
  if (probarPines) {
    d.toff(0);
    digitalWrite(pinStp, LOW);  delayMicroseconds(50); bool stpL = d.refl_step();
    digitalWrite(pinStp, HIGH); delayMicroseconds(50); bool stpH = d.refl_step();
    digitalWrite(pinStp, LOW);
    digitalWrite(pinDir, LOW);  delayMicroseconds(50); bool dirL = d.refr_dir();
    digitalWrite(pinDir, HIGH); delayMicroseconds(50); bool dirH = d.refr_dir();
    digitalWrite(pinDir, LOW);
    uint32_t ioin = d.IOIN();
    Serial.printf("[%s] Pines fisicos -> STP(L=%d,H=%d) DIR(L=%d,H=%d) EN=%lu sd_mode=%lu IOIN=0x%08lX\n",
                  nombre, stpL, stpH, dirL, dirH, (unsigned long)((ioin >> 4) & 1), (unsigned long)((ioin >> 6) & 1), (unsigned long)ioin);
    d.GSTAT(0x07); // limpiar banderas previas
    d.toff(4);
    delay(100);
  }
  uint8_t gs = d.GSTAT();
  uint32_t ds = d.DRV_STATUS();
  Serial.printf("[%s] Estado -> GSTAT=0x%02X(rst=%d err=%d uv_cp=%d) toff=%u cs=%u s2g=(%d,%d) ol=(%d,%d) ot=%d stst=%d MSCNT=%u DRV=0x%08lX\n",
                nombre, gs, gs & 1, (gs >> 1) & 1, (gs >> 2) & 1,
                d.toff(), d.cs_actual(), d.s2ga(), d.s2gb(), d.ola(), d.olb(),
                d.ot(), d.stst(), d.MSCNT(), (unsigned long)ds);
}

// Durante la espera inicial reintenta la configuracion: asi da igual si los
// 24 V llegan un poco despues que los 5 V del ESP32.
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
      if (ok) motoresOn(false);  // sin corriente hasta que termine la espera
    }
    Serial.printf("Arranque en %lu s...\n", (fin - millis() + 999) / 1000);
    delay(1000);
  }
  if (ok) {
    configurarDriver(driverX);   // reconfigura justo antes de mover
    configurarDriver(driverY);
    ok = comprobarDriver(driverX, "Driver 1 / X") & comprobarDriver(driverY, "Driver 2 / Y");
  }
  return ok;
}

// ---------------- Movimiento ----------------
long mm2pasos(float mm) { return lroundf(mm * PASOS_POR_MM); }

void moverA(float x_mm, float y_mm) {
  Serial.printf("  -> (%.1f, %.1f) mm\n", x_mm, y_mm);
  motorX.moveTo(mm2pasos(x_mm));
  motorY.moveTo(mm2pasos(y_mm));
  while (motorX.distanceToGo() != 0 || motorY.distanceToGo() != 0) {
    motorX.run();
    motorY.run();
  }
  delay(200);
}

void avisoInicio() {
  Serial.println("\n=== Aviso: vaiven X y Y ===");
  for (int i = 0; i < 2; i++) { moverA(VAIVEN_MM, 0); moverA(0, 0); }
  for (int i = 0; i < 2; i++) { moverA(0, VAIVEN_MM); moverA(0, 0); }
  delay(1000);
}

void rutinaCuadrado() {
  Serial.println("\n=== Rutina CUADRADO 100 x 100 mm ===");
  moverA(0, 0);
  moverA(100, 0);
  moverA(100, 100);
  moverA(0, 100);
  moverA(0, 0);
}

void rutinaZigzag() {
  const float ancho = 200, alto = 100, paso = 20;
  Serial.println("\n=== Rutina ZIGZAG 200 x 100 mm ===");
  bool derecha = true;
  for (float y = 0; y <= alto; y += paso) {
    moverA(derecha ? 0 : ancho, y);
    moverA(derecha ? ancho : 0, y);
    derecha = !derecha;
  }
  moverA(0, 0);
}

// ---------------- Setup / Loop ----------------
void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.println("\nRobot borra-pizarras - prueba AUTONOMA (SW_SPI)");

  pinMode(PIN_CS1, OUTPUT); digitalWrite(PIN_CS1, HIGH);
  pinMode(PIN_CS2, OUTPUT); digitalWrite(PIN_CS2, HIGH);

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
    motoresOn(false);
    Serial.println("Drivers sin respuesta: NO se movera. Revisar conexiones y reiniciar.");
    while (true) delay(1000);
  }

  diagnosticarDriver(driverX, "Driver 1 / X", PIN_STP1, PIN_DIR1, true);
  diagnosticarDriver(driverY, "Driver 2 / Y", PIN_STP2, PIN_DIR2, true);

  avisoInicio();
  diagnosticarDriver(driverX, "Driver 1 / X post-vaiven", PIN_STP1, PIN_DIR1, false);
  diagnosticarDriver(driverY, "Driver 2 / Y post-vaiven", PIN_STP2, PIN_DIR2, false);
  do {
    rutinaCuadrado();
    delay(PAUSA_RUTINAS_MS);
    rutinaZigzag();
    delay(PAUSA_RUTINAS_MS);
  } while (REPETIR);

  motoresOn(false);
  Serial.println("\nPrueba terminada. Motores sin corriente. Reiniciar para repetir.");
}

void loop() {}
