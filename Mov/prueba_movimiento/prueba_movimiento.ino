/*
 * Robot borra-pizarras - Sketch de PRUEBA de movimiento
 * ------------------------------------------------------
 * Hardware:
 *   - ESP32 DevKit (30 pines)
 *   - 2x TMC5160T Pro V1.0 en modo SPI (Driver 1 = eje X, Driver 2 = eje Y)
 *   - 2x NEMA 17, 1.5 A
 *   - VM = 24 V, VIO = 3.3 V (del ESP32), EN puenteados a GND, CLK sin conectar
 *
 * Librerias necesarias (Gestor de librerias del IDE de Arduino):
 *   - TMCStepper  (teemuatlut)
 *   - AccelStepper (Mike McCauley)
 *
 * Que hace:
 *   1. Configura ambos drivers por SPI y verifica que respondan.
 *   2. Espera un comando por el Monitor Serie (115200 baudios):
 *        c -> volver a comprobar la comunicacion con los drivers
 *        q -> rutina CUADRADO (100 x 100 mm)
 *        z -> rutina ZIGZAG  (200 x 100 mm, pasadas cada 20 mm)
 *        h -> volver al origen (0,0)
 *        x -> PARO: corta la corriente de los motores
 *        e -> reactivar los motores despues de un paro
 *   El origen (0,0) es la posicion donde esta el carro al encender.
 *   Todavia NO hay finales de carrera: colocar el carro lejos de los bordes
 *   (al menos 25 cm libres en +X y 15 cm libres en +Y) antes de probar.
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
#define R_SENSE        0.075f  // Resistencia de sensado del TMC5160T Pro
#define CORRIENTE_MA   400     // mA RMS (estable sin capacitores en VM; subir a 800-1000 mA con 100 uF en VM)
#define MICROPASOS     16

// ---------------- Mecanica ----------------
// Pasos por mm = (200 pasos/vuelta * MICROPASOS) / mm por vuelta
// Supuesto: correa GT2 (paso 2 mm) + polea de 20 dientes = 40 mm/vuelta -> 80 pasos/mm
// AJUSTAR cuando se conozca la polea real.
#define MM_POR_VUELTA  40.0f
const float PASOS_POR_MM = (200.0f * MICROPASOS) / MM_POR_VUELTA;

#define VELOCIDAD_MM_S     30.0f   // velocidad maxima de prueba (lenta)
#define ACELERACION_MM_S2  100.0f

// Invertir si el motor gira al reves de lo esperado
#define INVERTIR_X false
#define INVERTIR_Y false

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

volatile bool paro = false;

// ---------------- Configuracion del driver ----------------
void configurarDriver(TMC5160Stepper &d) {
  d.begin();
  d.toff(4);                 // habilita el puente H (toff=0 lo apaga)
  d.blank_time(24);
  d.rms_current(CORRIENTE_MA);
  d.microsteps(MICROPASOS);
  d.intpol(true);            // interpolacion a 256 micropasos (mas suave)
  d.TPOWERDOWN(10);
  d.iholddelay(6);
  d.en_pwm_mode(true);       // StealthChop: silencioso a baja velocidad
  d.pwm_autoscale(true);
  d.pwm_autograd(true);
}

bool comprobarDriver(TMC5160Stepper &d, const char *nombre) {
  uint8_t r = d.test_connection();
  uint8_t ver = d.version();
  Serial.printf("[%s] ", nombre);
  if (r == 0 && ver == 0x30) {
    Serial.printf("OK  version=0x%02X  corriente=%u mA  micropasos=%u\n",
                  ver, d.rms_current(), d.microsteps());
    return true;
  }
  if (r == 1 || ver == 0xFF) Serial.printf("ERROR: lee 0xFF (ver=0x%02X) -> revisar MISO, CS o VIO (3.3V)\n", ver);
  else if (r == 2 || ver == 0x00) Serial.printf("ERROR: lee 0 (ver=0x%02X) -> revisar VM (24V), VIO (3.3V) y GND comun\n", ver);
  else Serial.printf("ERROR: respuesta invalida (r=%u, ver=0x%02X, esperada 0x30)\n", r, ver);
  return false;
}

void comprobarDrivers() {
  Serial.println("\n--- Comprobando drivers por SPI ---");
  bool ok1 = comprobarDriver(driverX, "Driver 1 / X");
  bool ok2 = comprobarDriver(driverY, "Driver 2 / Y");
  if (ok1 && ok2) Serial.println("Ambos drivers responden correctamente.");
  else            Serial.println("Hay un problema de conexion. Revisar antes de mover.");
}

void motoresOn(bool on) {
  driverX.toff(on ? 4 : 0);
  driverY.toff(on ? 4 : 0);
}

// ---------------- Movimiento ----------------
long mm2pasos(float mm) { return lroundf(mm * PASOS_POR_MM); }

// Revisa el puerto serie durante el movimiento para permitir el paro con 'x'
void revisarParo() {
  if (Serial.available() && (Serial.peek() == 'x' || Serial.peek() == 'X')) {
    Serial.read();
    paro = true;
    motoresOn(false);
    motorX.setCurrentPosition(motorX.currentPosition());
    motorY.setCurrentPosition(motorY.currentPosition());
    Serial.println("!!! PARO: motores sin corriente. Enviar 'e' para reactivar.");
  }
}

// Mueve a la posicion absoluta (x, y) en mm. Ambos ejes arrancan a la vez.
bool moverA(float x_mm, float y_mm) {
  if (paro) return false;
  Serial.printf("  -> (%.1f, %.1f) mm\n", x_mm, y_mm);
  motorX.moveTo(mm2pasos(x_mm));
  motorY.moveTo(mm2pasos(y_mm));
  while (motorX.distanceToGo() != 0 || motorY.distanceToGo() != 0) {
    motorX.run();
    motorY.run();
    revisarParo();
    if (paro) return false;
  }
  delay(200);
  return true;
}

void rutinaCuadrado() {
  Serial.println("\n=== Rutina CUADRADO 100 x 100 mm ===");
  moverA(0, 0)     && moverA(100, 0) && moverA(100, 100) &&
  moverA(0, 100)   && moverA(0, 0);
  Serial.println(paro ? "Rutina interrumpida." : "Cuadrado terminado.");
}

void rutinaZigzag() {
  const float ancho = 200, alto = 100, paso = 20;
  Serial.println("\n=== Rutina ZIGZAG 200 x 100 mm ===");
  bool derecha = true;
  for (float y = 0; y <= alto && !paro; y += paso) {
    if (!moverA(derecha ? 0 : ancho, y)) break;
    if (!moverA(derecha ? ancho : 0, y)) break;
    derecha = !derecha;
  }
  moverA(0, 0);
  Serial.println(paro ? "Rutina interrumpida." : "Zigzag terminado.");
}

void imprimirMenu() {
  Serial.println("\nComandos: c=comprobar  q=cuadrado  z=zigzag  h=origen  x=paro  e=reactivar");
}

// ---------------- Setup / Loop ----------------
void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.println("\nRobot borra-pizarras - prueba de movimiento (SW_SPI)");
  Serial.printf("Pasos por mm (supuesto): %.2f\n", PASOS_POR_MM);

  pinMode(PIN_CS1, OUTPUT); digitalWrite(PIN_CS1, HIGH);
  pinMode(PIN_CS2, OUTPUT); digitalWrite(PIN_CS2, HIGH);

  configurarDriver(driverX);
  configurarDriver(driverY);
  comprobarDrivers();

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

  imprimirMenu();
}

void loop() {
  if (!Serial.available()) return;
  char c = Serial.read();
  switch (c) {
    case 'c': case 'C': comprobarDrivers(); break;
    case 'q': case 'Q': rutinaCuadrado(); break;
    case 'z': case 'Z': rutinaZigzag(); break;
    case 'h': case 'H': moverA(0, 0); break;
    case 'x': case 'X':
      paro = true; motoresOn(false);
      Serial.println("!!! PARO: motores sin corriente.");
      break;
    case 'e': case 'E':
      paro = false; motoresOn(true);
      Serial.println("Motores reactivados (la posicion se mantiene como referencia).");
      break;
    default: return;  // ignora saltos de linea, etc.
  }
  imprimirMenu();
}
