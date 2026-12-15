/*
 * Robot borra-pizarras - Firmware Completo WiFi (WebSocket + HTTP) y Doble Nucleo
 * ---------------------------------------------------------------------------------
 * Hardware validado (ver Mov/NOTAS_PROYECTO.md):
 *   - ESP32 DevKit (30 pines)
 *   - 2x TMC5160T Pro V1.0 por SW_SPI (Driver 1 = eje X, Driver 2 = eje Y)
 *   - 2x NEMA 17, 1.5 A, VM = 24 V
 *   - Solenoide 12 V por modulo rele en GPIO 32 (activo en LOW: LOW=abajo, HIGH=arriba)
 *   - 4 finales de carrera con INPUT_PULLUP (activos en LOW):
 *       X_MIN = D25, X_MAX = D26, Y_MIN = D14, Y_MAX = D13
 *   - PROHIBIDO usar GPIO 12 (pin de strapping VDD_SDIO con pull-ups en BSS138)
 *
 * Librerias:
 *   - TMCStepper (teemuatlut)
 *   - AccelStepper (Mike McCauley)
 *   - Estandar del core esp32: WiFi, WebServer, ESPmDNS, Preferences
 */

#include <Arduino.h>
#include <WiFi.h>
#include <WebServer.h>
#include <ESPmDNS.h>
#include <Preferences.h>
#include <TMCStepper.h>
#include <AccelStepper.h>
#include <math.h>
#include <string.h>
#include "robot_types.h"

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

// Finales de carrera (INPUT_PULLUP, activos en LOW)
#define PIN_X_MIN     25
#define PIN_X_MAX     26
#define PIN_Y_MIN     14
#define PIN_Y_MAX     13
#define FINAL_ACTIVO  LOW

// ---------------- Parametros de drivers ----------------
#define R_SENSE              0.075f
#define SOLENOID_SETTLE_MS   250
#define JOG_WATCHDOG_MS      350
#define TELEMETRY_PERIOD_MS  100
#define MAX_WS_CLIENTS       4
#define WS_MAX_FRAME_PAYLOAD 2048

// ---------------- Objetos Hardware (solo Core 1) ----------------
TMC5160Stepper driverX(PIN_CS1, R_SENSE, PIN_MOSI, PIN_MISO, PIN_SCK);
TMC5160Stepper driverY(PIN_CS2, R_SENSE, PIN_MOSI, PIN_MISO, PIN_SCK);

// Pausa minima en CS para cumplir t_CSH (>=177 ns) del TMC5160 en ESP32 a 240 MHz
void TMC2130Stepper::switchCSpin(bool state) {
  digitalWrite(_pinCS, state);
  delayMicroseconds(2);
}

AccelStepper motorX(AccelStepper::DRIVER, PIN_STP1, PIN_DIR1);
AccelStepper motorY(AccelStepper::DRIVER, PIN_STP2, PIN_DIR2);

// ---------------- Configuracion Persistente (NVS) ----------------
RobotConfig gCfg;
Preferences gPrefs;
portMUX_TYPE gCfgMux = portMUX_INITIALIZER_UNLOCKED;

// ---------------- Estados y Telemetria ----------------
const char *stateToStr(RobotState st) {
  switch (st) {
    case ST_IDLE:   return "IDLE";
    case ST_JOG:    return "JOG";
    case ST_GOTO:   return "GOTO";
    case ST_HOMING: return "HOMING";
    case ST_ERASE:  return "ERASE";
    case ST_PAUSED: return "PAUSED";
    case ST_ALARM:  return "ALARM";
    default:        return "IDLE";
  }
}

TelemetrySnapshot gTel;
portMUX_TYPE gTelMux = portMUX_INITIALIZER_UNLOCKED;

// ---------------- Cola de Comandos (Core 0 -> Core 1) ----------------
QueueHandle_t gCmdQueue = nullptr;
volatile bool gEmergencyStopFlag = false;
volatile bool gWifiReconnectRequested = false;

// ---------------- Servidores en Core 0 ----------------
WebServer httpServer(80);
WiFiServer wsServer(81);
WiFiClient wsClients[MAX_WS_CLIENTS];
bool wsClientActive[MAX_WS_CLIENTS] = {false, false, false, false};

// ============================================================================
// Utilidades JSON ligeras (sin dependencias externas)
// ============================================================================
static const char *findJsonKey(const char *json, const char *key) {
  if (!json || !key) return nullptr;
  char pattern[48];
  snprintf(pattern, sizeof(pattern), "\"%s\"", key);
  const char *p = strstr(json, pattern);
  while (p) {
    const char *after = p + strlen(pattern);
    while (*after == ' ' || *after == '\t' || *after == '\r' || *after == '\n') after++;
    if (*after == ':') {
      after++;
      while (*after == ' ' || *after == '\t' || *after == '\r' || *after == '\n') after++;
      return after;
    }
    p = strstr(p + 1, pattern);
  }
  return nullptr;
}

bool jsonGetString(const char *json, const char *key, char *out, size_t maxLen) {
  const char *v = findJsonKey(json, key);
  if (!v || *v != '\"') return false;
  v++;
  size_t i = 0;
  while (*v && *v != '\"' && i < maxLen - 1) {
    if (*v == '\\' && *(v + 1)) {
      v++;
    }
    out[i++] = *v++;
  }
  out[i] = '\0';
  return true;
}

bool jsonGetFloat(const char *json, const char *key, float &out) {
  const char *v = findJsonKey(json, key);
  if (!v) return false;
  char *endPtr = nullptr;
  float val = strtof(v, &endPtr);
  if (endPtr == v) return false;
  out = val;
  return true;
}

bool jsonGetInt(const char *json, const char *key, int &out) {
  const char *v = findJsonKey(json, key);
  if (!v) return false;
  char *endPtr = nullptr;
  long val = strtol(v, &endPtr, 10);
  if (endPtr == v) return false;
  out = (int)val;
  return true;
}

bool jsonGetBool(const char *json, const char *key, bool &out) {
  const char *v = findJsonKey(json, key);
  if (!v) return false;
  if (strncmp(v, "true", 4) == 0) {
    out = true;
    return true;
  }
  if (strncmp(v, "false", 5) == 0) {
    out = false;
    return true;
  }
  if (*v == '1') {
    out = true;
    return true;
  }
  if (*v == '0') {
    out = false;
    return true;
  }
  return false;
}

// ============================================================================
// SHA-1 + Base64 autocontenidos para Handshake RFC-6455
// ============================================================================
static inline uint32_t sha1Rol(uint32_t value, uint32_t bits) {
  return (value << bits) | (value >> (32 - bits));
}

void computeSha1(const uint8_t *data, size_t len, uint8_t hashOut[20]) {
  uint32_t h0 = 0x67452301;
  uint32_t h1 = 0xEFCDAB89;
  uint32_t h2 = 0x98BADCFE;
  uint32_t h3 = 0x10325476;
  uint32_t h4 = 0xC3D2E1F0;

  size_t newLen = len + 1;
  while (newLen % 64 != 56) newLen++;
  size_t totalLen = newLen + 8;

  uint8_t msg[256];
  if (totalLen > sizeof(msg)) totalLen = sizeof(msg);
  memset(msg, 0, totalLen);
  size_t copyLen = (len < sizeof(msg) - 9) ? len : (sizeof(msg) - 9);
  memcpy(msg, data, copyLen);
  msg[copyLen] = 0x80;

  uint64_t bitLen = (uint64_t)copyLen * 8ULL;
  for (int i = 0; i < 8; i++) {
    msg[newLen + i] = (uint8_t)((bitLen >> ((7 - i) * 8)) & 0xFF);
  }

  for (size_t offset = 0; offset < totalLen; offset += 64) {
    uint32_t w[80];
    for (int i = 0; i < 16; i++) {
      size_t idx = offset + i * 4;
      w[i] = ((uint32_t)msg[idx] << 24) |
             ((uint32_t)msg[idx + 1] << 16) |
             ((uint32_t)msg[idx + 2] << 8) |
             ((uint32_t)msg[idx + 3]);
    }
    for (int i = 16; i < 80; i++) {
      w[i] = sha1Rol(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
    }

    uint32_t a = h0, b = h1, c = h2, d = h3, e = h4;
    for (int i = 0; i < 80; i++) {
      uint32_t f, k;
      if (i < 20) {
        f = (b & c) | ((~b) & d);
        k = 0x5A827999;
      } else if (i < 40) {
        f = b ^ c ^ d;
        k = 0x6ED9EBA1;
      } else if (i < 60) {
        f = (b & c) | (b & d) | (c & d);
        k = 0x8F1BBCDC;
      } else {
        f = b ^ c ^ d;
        k = 0xCA62C1D6;
      }
      uint32_t temp = sha1Rol(a, 5) + f + e + k + w[i];
      e = d;
      d = c;
      c = sha1Rol(b, 30);
      b = a;
      a = temp;
    }
    h0 += a;
    h1 += b;
    h2 += c;
    h3 += d;
    h4 += e;
  }

  uint32_t hs[5] = {h0, h1, h2, h3, h4};
  for (int i = 0; i < 5; i++) {
    hashOut[i * 4 + 0] = (uint8_t)((hs[i] >> 24) & 0xFF);
    hashOut[i * 4 + 1] = (uint8_t)((hs[i] >> 16) & 0xFF);
    hashOut[i * 4 + 2] = (uint8_t)((hs[i] >> 8) & 0xFF);
    hashOut[i * 4 + 3] = (uint8_t)(hs[i] & 0xFF);
  }
}

void base64Encode(const uint8_t *in, size_t len, char *out) {
  static const char tbl[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  size_t i = 0, j = 0;
  while (i < len) {
    uint32_t a = i < len ? in[i++] : 0;
    uint32_t b = i < len ? in[i++] : 0;
    uint32_t c = i < len ? in[i++] : 0;
    uint32_t triple = (a << 16) | (b << 8) | c;
    out[j++] = tbl[(triple >> 18) & 0x3F];
    out[j++] = tbl[(triple >> 12) & 0x3F];
    out[j++] = tbl[(triple >> 6) & 0x3F];
    out[j++] = tbl[triple & 0x3F];
  }
  size_t mod = len % 3;
  if (mod == 1) {
    out[j - 1] = '=';
    out[j - 2] = '=';
  } else if (mod == 2) {
    out[j - 1] = '=';
  }
  out[j] = '\0';
}

// ============================================================================
// Configuracion en NVS (Preferences)
// ============================================================================
void loadConfig() {
  RobotConfig cfg;
  memset(&cfg, 0, sizeof(cfg));
  gPrefs.begin("robotcfg", true);
  strlcpy(cfg.staSsid, gPrefs.getString("sta_ssid", "").c_str(), sizeof(cfg.staSsid));
  strlcpy(cfg.staPass, gPrefs.getString("sta_pass", "").c_str(), sizeof(cfg.staPass));
  strlcpy(cfg.apSsid, gPrefs.getString("ap_ssid", "RobotPizarra-AP").c_str(), sizeof(cfg.apSsid));
  strlcpy(cfg.apPass, gPrefs.getString("ap_pass", "12345678").c_str(), sizeof(cfg.apPass));
  cfg.widthMm     = gPrefs.getFloat("width_mm", 1700.0f);
  cfg.heightMm    = gPrefs.getFloat("height_mm", 700.0f);
  cfg.stepsPerMm  = gPrefs.getFloat("steps_mm", 160.0f);
  cfg.maxSpeedMmS = gPrefs.getFloat("max_spd", 50.0f);
  cfg.accelMmS2   = gPrefs.getFloat("accel", 150.0f);
  cfg.currentMa   = (uint16_t)gPrefs.getUShort("curr_ma", 400);
  cfg.eraseStepMm = gPrefs.getFloat("erase_step", 35.0f);
  cfg.invertX     = gPrefs.getBool("inv_x", false);
  cfg.invertY     = gPrefs.getBool("inv_y", false);
  cfg.softLimits  = gPrefs.getBool("soft_lim", true);
  gPrefs.end();

  // Sanitizar limites razonables
  if (cfg.widthMm < 100.0f || cfg.widthMm > 5000.0f) cfg.widthMm = 1700.0f;
  if (cfg.heightMm < 100.0f || cfg.heightMm > 3000.0f) cfg.heightMm = 700.0f;
  if (cfg.stepsPerMm < 10.0f || cfg.stepsPerMm > 1000.0f) cfg.stepsPerMm = 160.0f;
  if (cfg.maxSpeedMmS < 5.0f || cfg.maxSpeedMmS > 150.0f) cfg.maxSpeedMmS = 50.0f;
  if (cfg.accelMmS2 < 20.0f || cfg.accelMmS2 > 800.0f) cfg.accelMmS2 = 150.0f;
  if (cfg.currentMa < 200 || cfg.currentMa > 1200) cfg.currentMa = 400;
  if (cfg.eraseStepMm < 10.0f || cfg.eraseStepMm > 150.0f) cfg.eraseStepMm = 35.0f;
  if (strlen(cfg.apSsid) == 0) strlcpy(cfg.apSsid, "RobotPizarra-AP", sizeof(cfg.apSsid));
  if (strlen(cfg.apPass) < 8) strlcpy(cfg.apPass, "12345678", sizeof(cfg.apPass));

  portENTER_CRITICAL(&gCfgMux);
  gCfg = cfg;
  portEXIT_CRITICAL(&gCfgMux);
}

void saveConfig(const RobotConfig &cfg) {
  gPrefs.begin("robotcfg", false);
  gPrefs.putString("sta_ssid", cfg.staSsid);
  gPrefs.putString("sta_pass", cfg.staPass);
  gPrefs.putString("ap_ssid", cfg.apSsid);
  gPrefs.putString("ap_pass", cfg.apPass);
  gPrefs.putFloat("width_mm", cfg.widthMm);
  gPrefs.putFloat("height_mm", cfg.heightMm);
  gPrefs.putFloat("steps_mm", cfg.stepsPerMm);
  gPrefs.putFloat("max_spd", cfg.maxSpeedMmS);
  gPrefs.putFloat("accel", cfg.accelMmS2);
  gPrefs.putUShort("curr_ma", cfg.currentMa);
  gPrefs.putFloat("erase_step", cfg.eraseStepMm);
  gPrefs.putBool("inv_x", cfg.invertX);
  gPrefs.putBool("inv_y", cfg.invertY);
  gPrefs.putBool("soft_lim", cfg.softLimits);
  gPrefs.end();
}

RobotConfig getConfigCopy() {
  RobotConfig copy;
  portENTER_CRITICAL(&gCfgMux);
  copy = gCfg;
  portEXIT_CRITICAL(&gCfgMux);
  return copy;
}

// ============================================================================
// Comunicacion Core 0 <-> Core 1
// ============================================================================
bool enqueueCommand(const RobotCmd &cmd) {
  if (cmd.type == CMD_STOP) {
    gEmergencyStopFlag = true;
    xQueueReset(gCmdQueue);
  }
  return xQueueSend(gCmdQueue, &cmd, pdMS_TO_TICKS(10)) == pdTRUE;
}

void dispatchJsonCommand(const char *json) {
  char cmdStr[24] = {0};
  if (!jsonGetString(json, "cmd", cmdStr, sizeof(cmdStr))) return;

  RobotCmd cmd;
  memset(&cmd, 0, sizeof(cmd));

  if (strcmp(cmdStr, "stop") == 0) {
    cmd.type = CMD_STOP;
    enqueueCommand(cmd);
  } else if (strcmp(cmdStr, "jog") == 0) {
    cmd.type = CMD_JOG;
    jsonGetFloat(json, "vx", cmd.x1);
    jsonGetFloat(json, "vy", cmd.y1);
    enqueueCommand(cmd);
  } else if (strcmp(cmdStr, "goto") == 0) {
    cmd.type = CMD_GOTO;
    jsonGetFloat(json, "x", cmd.x1);
    jsonGetFloat(json, "y", cmd.y1);
    enqueueCommand(cmd);
  } else if (strcmp(cmdStr, "home") == 0) {
    cmd.type = CMD_HOME;
    enqueueCommand(cmd);
  } else if (strcmp(cmdStr, "set_zero") == 0) {
    cmd.type = CMD_SET_ZERO;
    enqueueCommand(cmd);
  } else if (strcmp(cmdStr, "erase") == 0) {
    RobotConfig cfg = getConfigCopy();
    cmd.type = CMD_ERASE;
    cmd.x1 = 0.0f;
    cmd.y1 = 0.0f;
    cmd.x2 = cfg.widthMm;
    cmd.y2 = cfg.heightMm;
    cmd.step = cfg.eraseStepMm;
    jsonGetFloat(json, "x1", cmd.x1);
    jsonGetFloat(json, "y1", cmd.y1);
    jsonGetFloat(json, "x2", cmd.x2);
    jsonGetFloat(json, "y2", cmd.y2);
    jsonGetFloat(json, "step", cmd.step);
    enqueueCommand(cmd);
  } else if (strcmp(cmdStr, "pause") == 0) {
    cmd.type = CMD_PAUSE;
    enqueueCommand(cmd);
  } else if (strcmp(cmdStr, "resume") == 0) {
    cmd.type = CMD_RESUME;
    enqueueCommand(cmd);
  } else if (strcmp(cmdStr, "solenoid") == 0) {
    cmd.type = CMD_SOLENOID;
    bool down = false;
    jsonGetBool(json, "down", down);
    cmd.flag = down;
    enqueueCommand(cmd);
  } else if (strcmp(cmdStr, "motors") == 0) {
    cmd.type = CMD_MOTORS;
    bool on = false;
    jsonGetBool(json, "on", on);
    cmd.flag = on;
    enqueueCommand(cmd);
  } else if (strcmp(cmdStr, "check_drivers") == 0) {
    cmd.type = CMD_CHECK_DRIVERS;
    enqueueCommand(cmd);
  }
}

void buildStatusJson(char *out, size_t maxLen) {
  TelemetrySnapshot t;
  portENTER_CRITICAL(&gTelMux);
  t = gTel;
  portEXIT_CRITICAL(&gTelMux);

  RobotConfig c = getConfigCopy();

  snprintf(out, maxLen,
           "{\"state\":\"%s\",\"x\":%.1f,\"y\":%.1f,"
           "\"solenoidDown\":%s,\"motorsEnabled\":%s,\"homed\":%s,"
           "\"drivers\":{\"x\":%s,\"y\":%s},"
           "\"limits\":{\"xMin\":%s,\"xMax\":%s,\"yMin\":%s,\"yMax\":%s},"
           "\"progress\":%u,"
           "\"board\":{\"w\":%.0f,\"h\":%.0f,\"step\":%.1f},"
           "\"wifi\":{\"staConnected\":%s,\"staIp\":\"%s\",\"apIp\":\"%s\",\"staSsid\":\"%s\"},"
           "\"msg\":\"%s\"}",
           stateToStr(t.state),
           t.xMm, t.yMm,
           t.solenoidDown ? "true" : "false",
           t.motorsEnabled ? "true" : "false",
           t.homed ? "true" : "false",
           t.driverXOk ? "true" : "false",
           t.driverYOk ? "true" : "false",
           t.limXMin ? "true" : "false",
           t.limXMax ? "true" : "false",
           t.limYMin ? "true" : "false",
           t.limYMax ? "true" : "false",
           (unsigned)t.progressPct,
           c.widthMm, c.heightMm, c.eraseStepMm,
           t.staConnected ? "true" : "false",
           t.staIp, t.apIp, c.staSsid,
           t.lastMsg);
}

void buildConfigJson(char *out, size_t maxLen) {
  RobotConfig c = getConfigCopy();
  bool hasPass = strlen(c.staPass) > 0;
  snprintf(out, maxLen,
           "{\"staSsid\":\"%s\",\"hasStaPass\":%s,\"apSsid\":\"%s\","
           "\"widthMm\":%.0f,\"heightMm\":%.0f,\"stepsPerMm\":%.2f,"
           "\"maxSpeedMmS\":%.1f,\"accelMmS2\":%.1f,\"currentMa\":%u,"
           "\"eraseStepMm\":%.1f,\"invertX\":%s,\"invertY\":%s,\"softLimits\":%s}",
           c.staSsid,
           hasPass ? "true" : "false",
           c.apSsid,
           c.widthMm, c.heightMm, c.stepsPerMm,
           c.maxSpeedMmS, c.accelMmS2, (unsigned)c.currentMa,
           c.eraseStepMm,
           c.invertX ? "true" : "false",
           c.invertY ? "true" : "false",
           c.softLimits ? "true" : "false");
}

// ============================================================================
// Red WiFi Dual + mDNS + HTTP REST + WebSocket RFC-6455 (Core 0)
// ============================================================================
void setupWiFiNetwork() {
  RobotConfig cfg = getConfigCopy();

  WiFi.disconnect(true);
  delay(100);
  WiFi.mode(WIFI_AP_STA);
  WiFi.softAP(cfg.apSsid, cfg.apPass);
  IPAddress apIp = WiFi.softAPIP();

  bool staOk = false;
  if (strlen(cfg.staSsid) > 0) {
    Serial.printf("[WiFi] Conectando a STA '%s'...\n", cfg.staSsid);
    WiFi.begin(cfg.staSsid, cfg.staPass);
    unsigned long start = millis();
    while (WiFi.status() != WL_CONNECTED && (millis() - start) < 8000) {
      delay(250);
    }
    staOk = (WiFi.status() == WL_CONNECTED);
  }

  if (staOk) {
    Serial.printf("[WiFi] Conectado a '%s' -> IP: %s\n",
                  cfg.staSsid, WiFi.localIP().toString().c_str());
  } else {
    Serial.printf("[WiFi] Modo respaldo AP activo: '%s' -> IP: %s (clave: %s)\n",
                  cfg.apSsid, apIp.toString().c_str(), cfg.apPass);
  }

  MDNS.end();
  if (MDNS.begin("robotpizarra")) {
    MDNS.addService("http", "tcp", 80);
    MDNS.addService("ws", "tcp", 81);
    Serial.println("[mDNS] Disponible en http://robotpizarra.local");
  }

  portENTER_CRITICAL(&gTelMux);
  gTel.staConnected = staOk;
  strlcpy(gTel.apIp, apIp.toString().c_str(), sizeof(gTel.apIp));
  if (staOk) {
    strlcpy(gTel.staIp, WiFi.localIP().toString().c_str(), sizeof(gTel.staIp));
  } else {
    gTel.staIp[0] = '\0';
  }
  portEXIT_CRITICAL(&gTelMux);
}

void sendCorsHeaders() {
  httpServer.sendHeader("Access-Control-Allow-Origin", "*");
  httpServer.sendHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  httpServer.sendHeader("Access-Control-Allow-Headers", "Content-Type");
}

void handleOptions() {
  sendCorsHeaders();
  httpServer.send(204);
}

void handleGetStatus() {
  char buf[640];
  buildStatusJson(buf, sizeof(buf));
  sendCorsHeaders();
  httpServer.send(200, "application/json", buf);
}

void handleGetConfig() {
  char buf[512];
  buildConfigJson(buf, sizeof(buf));
  sendCorsHeaders();
  httpServer.send(200, "application/json", buf);
}

void handlePostConfig() {
  if (!httpServer.hasArg("plain")) {
    sendCorsHeaders();
    httpServer.send(400, "application/json", "{\"error\":\"Missing body\"}");
    return;
  }

  String bodyStr = httpServer.arg("plain");
  const char *body = bodyStr.c_str();
  RobotConfig cfg = getConfigCopy();

  char tmp[64];
  if (jsonGetString(body, "staSsid", tmp, sizeof(tmp))) {
    strlcpy(cfg.staSsid, tmp, sizeof(cfg.staSsid));
  }
  if (jsonGetString(body, "staPass", tmp, sizeof(tmp))) {
    // Solo actualizar contrasena si se envio un valor no vacio o si se limpia el SSID
    if (strlen(tmp) > 0 || strlen(cfg.staSsid) == 0) {
      strlcpy(cfg.staPass, tmp, sizeof(cfg.staPass));
    }
  }
  if (jsonGetFloat(body, "widthMm", cfg.widthMm)) {
    if (cfg.widthMm < 100.0f) cfg.widthMm = 100.0f;
    if (cfg.widthMm > 5000.0f) cfg.widthMm = 5000.0f;
  }
  if (jsonGetFloat(body, "heightMm", cfg.heightMm)) {
    if (cfg.heightMm < 100.0f) cfg.heightMm = 100.0f;
    if (cfg.heightMm > 3000.0f) cfg.heightMm = 3000.0f;
  }
  if (jsonGetFloat(body, "stepsPerMm", cfg.stepsPerMm)) {
    if (cfg.stepsPerMm < 10.0f) cfg.stepsPerMm = 10.0f;
    if (cfg.stepsPerMm > 1000.0f) cfg.stepsPerMm = 1000.0f;
  }
  if (jsonGetFloat(body, "maxSpeedMmS", cfg.maxSpeedMmS)) {
    if (cfg.maxSpeedMmS < 5.0f) cfg.maxSpeedMmS = 5.0f;
    if (cfg.maxSpeedMmS > 150.0f) cfg.maxSpeedMmS = 150.0f;
  }
  if (jsonGetFloat(body, "accelMmS2", cfg.accelMmS2)) {
    if (cfg.accelMmS2 < 20.0f) cfg.accelMmS2 = 20.0f;
    if (cfg.accelMmS2 > 800.0f) cfg.accelMmS2 = 800.0f;
  }
  int curr = (int)cfg.currentMa;
  if (jsonGetInt(body, "currentMa", curr)) {
    if (curr < 200) curr = 200;
    if (curr > 1200) curr = 1200;
    cfg.currentMa = (uint16_t)curr;
  }
  if (jsonGetFloat(body, "eraseStepMm", cfg.eraseStepMm)) {
    if (cfg.eraseStepMm < 10.0f) cfg.eraseStepMm = 10.0f;
    if (cfg.eraseStepMm > 150.0f) cfg.eraseStepMm = 150.0f;
  }
  jsonGetBool(body, "invertX", cfg.invertX);
  jsonGetBool(body, "invertY", cfg.invertY);
  jsonGetBool(body, "softLimits", cfg.softLimits);

  portENTER_CRITICAL(&gCfgMux);
  gCfg = cfg;
  portEXIT_CRITICAL(&gCfgMux);
  saveConfig(cfg);

  RobotCmd cmd;
  memset(&cmd, 0, sizeof(cmd));
  cmd.type = CMD_APPLY_CONFIG;
  enqueueCommand(cmd);

  bool reconnectWifi = false;
  jsonGetBool(body, "reconnectWifi", reconnectWifi);

  char resp[512];
  buildConfigJson(resp, sizeof(resp));
  sendCorsHeaders();
  httpServer.send(200, "application/json", resp);

  if (reconnectWifi) {
    gWifiReconnectRequested = true;
  }
}

void handlePostCmd() {
  if (!httpServer.hasArg("plain")) {
    sendCorsHeaders();
    httpServer.send(400, "application/json", "{\"error\":\"Missing body\"}");
    return;
  }
  dispatchJsonCommand(httpServer.arg("plain").c_str());
  char buf[640];
  buildStatusJson(buf, sizeof(buf));
  sendCorsHeaders();
  httpServer.send(200, "application/json", buf);
}

bool wsSendFrame(WiFiClient &client, uint8_t opcode, const uint8_t *payload, size_t len) {
  if (!client || !client.connected()) return false;
  uint8_t header[4];
  size_t headerLen = 0;
  header[0] = 0x80 | (opcode & 0x0F);
  if (len < 126) {
    header[1] = (uint8_t)len;
    headerLen = 2;
  } else if (len <= 65535) {
    header[1] = 126;
    header[2] = (uint8_t)((len >> 8) & 0xFF);
    header[3] = (uint8_t)(len & 0xFF);
    headerLen = 4;
  } else {
    return false;
  }
  if (client.write(header, headerLen) != headerLen) return false;
  if (len > 0 && client.write(payload, len) != len) return false;
  return true;
}

void wsBroadcastText(const char *text, size_t len) {
  for (int i = 0; i < MAX_WS_CLIENTS; i++) {
    if (wsClientActive[i]) {
      if (!wsClients[i].connected() ||
          !wsSendFrame(wsClients[i], 0x1, (const uint8_t *)text, len)) {
        wsClients[i].stop();
        wsClientActive[i] = false;
      }
    }
  }
}

bool readExactBytes(WiFiClient &client, uint8_t *buf, size_t n, uint32_t timeoutMs) {
  size_t got = 0;
  unsigned long start = millis();
  while (got < n) {
    if (!client.connected()) return false;
    int avail = client.available();
    if (avail > 0) {
      int r = client.read(buf + got, n - got);
      if (r > 0) got += (size_t)r;
    } else {
      if (millis() - start > timeoutMs) return false;
      vTaskDelay(1);
    }
  }
  return true;
}

void handleWsHandshake(WiFiClient &newClient) {
  newClient.setNoDelay(true);
  String req = "";
  unsigned long start = millis();
  while (millis() - start < 500) {
    while (newClient.available()) {
      char ch = (char)newClient.read();
      req += ch;
      if (req.endsWith("\r\n\r\n")) break;
    }
    if (req.endsWith("\r\n\r\n")) break;
    vTaskDelay(1);
  }

  int keyIdx = req.indexOf("Sec-WebSocket-Key:");
  if (keyIdx < 0) keyIdx = req.indexOf("sec-websocket-key:");
  if (keyIdx < 0) {
    newClient.stop();
    return;
  }

  int lineEnd = req.indexOf("\r\n", keyIdx);
  if (lineEnd < 0) {
    newClient.stop();
    return;
  }

  String key = req.substring(keyIdx + 18, lineEnd);
  key.trim();
  String concat = key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

  uint8_t sha1[20];
  computeSha1((const uint8_t *)concat.c_str(), concat.length(), sha1);
  char acceptKey[40];
  base64Encode(sha1, 20, acceptKey);

  String resp = "HTTP/1.1 101 Switching Protocols\r\n"
                "Upgrade: websocket\r\n"
                "Connection: Upgrade\r\n"
                "Sec-WebSocket-Accept: " + String(acceptKey) + "\r\n\r\n";
  newClient.print(resp);

  int slot = -1;
  for (int i = 0; i < MAX_WS_CLIENTS; i++) {
    if (!wsClientActive[i] || !wsClients[i].connected()) {
      if (wsClientActive[i]) wsClients[i].stop();
      slot = i;
      break;
    }
  }
  if (slot < 0) {
    wsClients[0].stop();
    slot = 0;
  }
  wsClients[slot] = newClient;
  wsClientActive[slot] = true;

  char statusBuf[640];
  buildStatusJson(statusBuf, sizeof(statusBuf));
  wsSendFrame(wsClients[slot], 0x1, (const uint8_t *)statusBuf, strlen(statusBuf));
}

void processWsClient(int idx) {
  WiFiClient &c = wsClients[idx];
  if (!c.connected()) {
    c.stop();
    wsClientActive[idx] = false;
    return;
  }
  if (c.available() < 2) return;

  uint8_t b0 = (uint8_t)c.read();
  uint8_t b1 = (uint8_t)c.read();
  uint8_t opcode = b0 & 0x0F;
  bool masked = (b1 & 0x80) != 0;
  uint64_t payloadLen = b1 & 0x7F;

  if (payloadLen == 126) {
    uint8_t ext[2];
    if (!readExactBytes(c, ext, 2, 100)) return;
    payloadLen = ((uint64_t)ext[0] << 8) | ext[1];
  } else if (payloadLen == 127) {
    c.stop();
    wsClientActive[idx] = false;
    return;
  }

  uint8_t mask[4] = {0, 0, 0, 0};
  if (masked && !readExactBytes(c, mask, 4, 100)) return;

  if (payloadLen > WS_MAX_FRAME_PAYLOAD) {
    c.stop();
    wsClientActive[idx] = false;
    return;
  }

  static uint8_t payload[WS_MAX_FRAME_PAYLOAD + 1];
  if (payloadLen > 0) {
    if (!readExactBytes(c, payload, (size_t)payloadLen, 150)) return;
    if (masked) {
      for (size_t i = 0; i < (size_t)payloadLen; i++) {
        payload[i] ^= mask[i & 3];
      }
    }
  }
  payload[payloadLen] = '\0';

  if (opcode == 0x8) {
    wsSendFrame(c, 0x8, nullptr, 0);
    c.stop();
    wsClientActive[idx] = false;
  } else if (opcode == 0x9) {
    wsSendFrame(c, 0xA, payload, (size_t)payloadLen);
  } else if (opcode == 0x1) {
    dispatchJsonCommand((const char *)payload);
  }
}

void commTask(void *pvParameters) {
  (void)pvParameters;
  unsigned long lastTelemetry = 0;
  unsigned long lastWifiCheck = 0;

  for (;;) {
    if (gWifiReconnectRequested) {
      gWifiReconnectRequested = false;
      for (int i = 0; i < MAX_WS_CLIENTS; i++) {
        if (wsClientActive[i]) {
          wsClients[i].stop();
          wsClientActive[i] = false;
        }
      }
      setupWiFiNetwork();
    }

    httpServer.handleClient();

    if (wsServer.hasClient()) {
      WiFiClient incoming = wsServer.available();
      if (incoming) handleWsHandshake(incoming);
    }

    for (int i = 0; i < MAX_WS_CLIENTS; i++) {
      if (wsClientActive[i]) processWsClient(i);
    }

    unsigned long now = millis();
    if (now - lastWifiCheck >= 2000) {
      lastWifiCheck = now;
      bool staOk = (WiFi.status() == WL_CONNECTED);
      portENTER_CRITICAL(&gTelMux);
      gTel.staConnected = staOk;
      if (staOk) {
        strlcpy(gTel.staIp, WiFi.localIP().toString().c_str(), sizeof(gTel.staIp));
      } else {
        gTel.staIp[0] = '\0';
      }
      portEXIT_CRITICAL(&gTelMux);
    }

    if (now - lastTelemetry >= TELEMETRY_PERIOD_MS) {
      lastTelemetry = now;
      char buf[640];
      buildStatusJson(buf, sizeof(buf));
      wsBroadcastText(buf, strlen(buf));
    }

    vTaskDelay(pdMS_TO_TICKS(5));
  }
}

// ============================================================================
// Control de Hardware y Maquina de Estados (EXCLUSIVO Core 1)
// ============================================================================
static RobotState gState = ST_IDLE;
static bool gSolenoidDown = false;
static bool gMotorsEnabled = false;
static bool gHomed = false;
static bool gDriverXOk = false;
static bool gDriverYOk = false;
static char gLastMsg[64] = "Sistema listo";
static uint8_t gProgressPct = 0;

// Variables de JOG
static float gJogTargetVx = 0.0f;
static float gJogTargetVy = 0.0f;
static float gJogCurVx = 0.0f;
static float gJogCurVy = 0.0f;
static unsigned long gLastJogCmdMs = 0;
static unsigned long gLastJogRampMs = 0;

// Variables de HOMING
enum HomingPhase : uint8_t {
  HM_WAIT_SOLENOID = 0,
  HM_SEEK_X_FAST,
  HM_BACKOFF_X,
  HM_SEEK_X_SLOW,
  HM_RELEASE_X,
  HM_SEEK_Y_FAST,
  HM_BACKOFF_Y,
  HM_SEEK_Y_SLOW,
  HM_RELEASE_Y
};
static HomingPhase gHomePhase = HM_WAIT_SOLENOID;
static unsigned long gPhaseTimerMs = 0;

// Variables de ERASE (Zigzag no bloqueante)
enum ErasePhase : uint8_t {
  ER_LIFT_TO_START = 0,
  ER_WAIT_LIFT_START,
  ER_MOVE_START,
  ER_DROP_SOLENOID,
  ER_WAIT_DROP,
  ER_SWEEP_MOVE,
  ER_LIFT_END,
  ER_WAIT_LIFT_END,
  ER_RETURN_ORIGIN
};
static ErasePhase gErasePhase = ER_LIFT_TO_START;
static ErasePhase gPausedFromPhase = ER_SWEEP_MOVE;
static bool gPausedSolenoidWasDown = false;
static float gEraseXMin = 0, gEraseXMax = 0, gEraseYMin = 0, gEraseYMax = 0;
static float gEraseStep = 35.0f;
static float gEraseCurY = 0.0f;
static bool gEraseGoRight = true;
static uint16_t gEraseTotalPasses = 1;
static uint16_t gEraseDonePasses = 0;
static bool gEraseAligningToEdge = false;

void setLastMsg(const char *msg) {
  strlcpy(gLastMsg, msg, sizeof(gLastMsg));
}

long mmToSteps(float mm, float stepsPerMm) {
  return lroundf(mm * stepsPerMm);
}

float stepsToMm(long steps, float stepsPerMm) {
  return (float)steps / stepsPerMm;
}

bool readLimitDebounced(uint8_t pin) {
  return digitalRead(pin) == FINAL_ACTIVO &&
         digitalRead(pin) == FINAL_ACTIVO &&
         digitalRead(pin) == FINAL_ACTIVO;
}

HardwareLimits readAllLimits() {
  HardwareLimits l;
  l.xMin = readLimitDebounced(PIN_X_MIN);
  l.xMax = readLimitDebounced(PIN_X_MAX);
  l.yMin = readLimitDebounced(PIN_Y_MIN);
  l.yMax = readLimitDebounced(PIN_Y_MAX);
  return l;
}

void setSolenoid(bool down, bool settleDelay = false) {
  digitalWrite(PIN_SOLENOIDE, down ? SOLENOIDE_ABAJO : SOLENOIDE_ARRIBA);
  gSolenoidDown = down;
  if (settleDelay) delay(SOLENOID_SETTLE_MS);
}

void setMotorsEnabled(bool on) {
  driverX.toff(on ? 4 : 0);
  driverY.toff(on ? 4 : 0);
  gMotorsEnabled = on;
}

void configureDriver(TMC5160Stepper &d, uint16_t currentMa) {
  d.begin();
  d.toff(gMotorsEnabled ? 4 : 0);
  d.blank_time(24);
  d.rms_current(currentMa);
  d.microsteps(32);
  d.intpol(true);
  d.TPOWERDOWN(10);
  d.iholddelay(6);
  d.en_pwm_mode(true);
  d.pwm_autoscale(true);
  d.pwm_autograd(true);
}

bool checkDriver(TMC5160Stepper &d, const char *name) {
  uint8_t r = d.test_connection();
  uint8_t ver = d.version();
  bool ok = (r == 0 && ver == 0x30);
  Serial.printf("[%s] %s (r=%u, ver=0x%02X, I=%u mA)\n",
                name, ok ? "OK" : "ERROR", r, ver, d.rms_current());
  return ok;
}

void applyMotionConfig() {
  RobotConfig cfg = getConfigCopy();
  configureDriver(driverX, cfg.currentMa);
  configureDriver(driverY, cfg.currentMa);
  gDriverXOk = checkDriver(driverX, "Driver 1 / X");
  gDriverYOk = checkDriver(driverY, "Driver 2 / Y");

  float vmax = cfg.maxSpeedMmS * cfg.stepsPerMm;
  float acc  = cfg.accelMmS2 * cfg.stepsPerMm;
  motorX.setMaxSpeed(vmax);
  motorX.setAcceleration(acc);
  motorY.setMaxSpeed(vmax);
  motorY.setAcceleration(acc);
  motorX.setPinsInverted(cfg.invertX, false, false);
  motorY.setPinsInverted(cfg.invertY, false, false);
  motorX.setMinPulseWidth(2);
  motorY.setMinPulseWidth(2);
}

void executeEmergencyStop(const char *reason) {
  gEmergencyStopFlag = false;
  setSolenoid(false, false);
  setMotorsEnabled(false);
  motorX.setSpeed(0);
  motorY.setSpeed(0);
  motorX.setCurrentPosition(motorX.currentPosition());
  motorY.setCurrentPosition(motorY.currentPosition());
  gJogTargetVx = 0.0f;
  gJogTargetVy = 0.0f;
  gJogCurVx = 0.0f;
  gJogCurVy = 0.0f;
  gProgressPct = 0;
  gState = ST_IDLE;
  setLastMsg(reason);
  Serial.printf("!!! PARO: %s\n", reason);
}

void syncTelemetry(const HardwareLimits &lim, const RobotConfig &cfg) {
  float x = stepsToMm(motorX.currentPosition(), cfg.stepsPerMm);
  float y = stepsToMm(motorY.currentPosition(), cfg.stepsPerMm);

  portENTER_CRITICAL(&gTelMux);
  gTel.state = gState;
  gTel.xMm = x;
  gTel.yMm = y;
  gTel.solenoidDown = gSolenoidDown;
  gTel.motorsEnabled = gMotorsEnabled;
  gTel.homed = gHomed;
  gTel.driverXOk = gDriverXOk;
  gTel.driverYOk = gDriverYOk;
  gTel.limXMin = lim.xMin;
  gTel.limXMax = lim.xMax;
  gTel.limYMin = lim.yMin;
  gTel.limYMax = lim.yMax;
  gTel.progressPct = gProgressPct;
  strlcpy(gTel.lastMsg, gLastMsg, sizeof(gTel.lastMsg));
  portEXIT_CRITICAL(&gTelMux);
}

// Restringe velocidades segun finales de carrera fisicos y limites por software
void applyDirectionalLimits(float &vx, float &vy,
                            const HardwareLimits &lim,
                            const RobotConfig &cfg) {
  float x = stepsToMm(motorX.currentPosition(), cfg.stepsPerMm);
  float y = stepsToMm(motorY.currentPosition(), cfg.stepsPerMm);

  if (lim.xMin && vx < 0.0f) vx = 0.0f;
  if (lim.xMax && vx > 0.0f) vx = 0.0f;
  if (lim.yMin && vy < 0.0f) vy = 0.0f;
  if (lim.yMax && vy > 0.0f) vy = 0.0f;

  if (cfg.softLimits && gHomed) {
    if (x <= 0.0f && vx < 0.0f) vx = 0.0f;
    if (x >= cfg.widthMm && vx > 0.0f) vx = 0.0f;
    if (y <= 0.0f && vy < 0.0f) vy = 0.0f;
    if (y >= cfg.heightMm && vy > 0.0f) vy = 0.0f;
  }
}

bool checkTargetBlockedByLimits(long targetXSteps, long targetYSteps,
                                const HardwareLimits &lim,
                                const RobotConfig &cfg) {
  long dx = targetXSteps - motorX.currentPosition();
  long dy = targetYSteps - motorY.currentPosition();

  if (lim.xMin && dx < 0) return true;
  if (lim.xMax && dx > 0) return true;
  if (lim.yMin && dy < 0) return true;
  if (lim.yMax && dy > 0) return true;

  if (cfg.softLimits && gHomed) {
    float tx = stepsToMm(targetXSteps, cfg.stepsPerMm);
    float ty = stepsToMm(targetYSteps, cfg.stepsPerMm);
    if ((tx < -0.5f && dx < 0) || (tx > cfg.widthMm + 0.5f && dx > 0)) return true;
    if ((ty < -0.5f && dy < 0) || (ty > cfg.heightMm + 0.5f && dy > 0)) return true;
  }
  return false;
}

void startGoto(float xMm, float yMm, const RobotConfig &cfg) {
  if (xMm < 0.0f) xMm = 0.0f;
  if (yMm < 0.0f) yMm = 0.0f;
  if (xMm > cfg.widthMm) xMm = cfg.widthMm;
  if (yMm > cfg.heightMm) yMm = cfg.heightMm;

  if (!gMotorsEnabled) setMotorsEnabled(true);
  long tx = mmToSteps(xMm, cfg.stepsPerMm);
  long ty = mmToSteps(yMm, cfg.stepsPerMm);
  motorX.moveTo(tx);
  motorY.moveTo(ty);
  gState = ST_GOTO;
  char msg[64];
  snprintf(msg, sizeof(msg), "Moviendo a (%.0f, %.0f) mm", xMm, yMm);
  setLastMsg(msg);
}

void startHoming() {
  if (!gMotorsEnabled) setMotorsEnabled(true);
  setSolenoid(false, false);
  gHomePhase = HM_WAIT_SOLENOID;
  gPhaseTimerMs = millis();
  gProgressPct = 0;
  gState = ST_HOMING;
  setLastMsg("Buscando origen (Homing)...");
}

void startErase(const RobotCmd &cmd, const RobotConfig &cfg) {
  float x1 = fminf(cmd.x1, cmd.x2);
  float x2 = fmaxf(cmd.x1, cmd.x2);
  float y1 = fminf(cmd.y1, cmd.y2);
  float y2 = fmaxf(cmd.y1, cmd.y2);

  x1 = fmaxf(0.0f, fminf(cfg.widthMm, x1));
  x2 = fmaxf(0.0f, fminf(cfg.widthMm, x2));
  y1 = fmaxf(0.0f, fminf(cfg.heightMm, y1));
  y2 = fmaxf(0.0f, fminf(cfg.heightMm, y2));

  if ((x2 - x1) < 5.0f && (y2 - y1) < 5.0f) {
    setLastMsg("Zona de borrado demasiado pequena");
    return;
  }

  gEraseXMin = x1;
  gEraseXMax = x2;
  gEraseYMin = y1;
  gEraseYMax = y2;
  gEraseStep = (cmd.step >= 10.0f && cmd.step <= 150.0f) ? cmd.step : cfg.eraseStepMm;
  gEraseCurY = gEraseYMin;
  gEraseGoRight = true;
  gEraseAligningToEdge = false;

  float spanY = gEraseYMax - gEraseYMin;
  uint16_t passes = (uint16_t)(floorf(spanY / gEraseStep)) + 1;
  if (fmodf(spanY, gEraseStep) > 1.0f) passes++;
  if (passes == 0) passes = 1;
  gEraseTotalPasses = passes;
  gEraseDonePasses = 0;
  gProgressPct = 0;

  if (!gMotorsEnabled) setMotorsEnabled(true);
  setSolenoid(false, false);
  gErasePhase = ER_LIFT_TO_START;
  gPhaseTimerMs = millis();
  gState = ST_ERASE;
  setLastMsg("Iniciando borrado en zigzag...");
}

void stepJogState(const HardwareLimits &lim, const RobotConfig &cfg) {
  unsigned long now = millis();
  if (now - gLastJogCmdMs > JOG_WATCHDOG_MS) {
    gJogTargetVx = 0.0f;
    gJogTargetVy = 0.0f;
  }

  float tvx = gJogTargetVx;
  float tvy = gJogTargetVy;
  applyDirectionalLimits(tvx, tvy, lim, cfg);

  // Proteccion: si toca un final de carrera mientras baja el solenoide, levantarlo
  if ((lim.xMin || lim.xMax || lim.yMin || lim.yMax) && gSolenoidDown) {
    if ((lim.xMin && gJogCurVx < 0) || (lim.xMax && gJogCurVx > 0) ||
        (lim.yMin && gJogCurVy < 0) || (lim.yMax && gJogCurVy > 0)) {
      setSolenoid(false, false);
    }
  }

  if (now - gLastJogRampMs >= 5) {
    float dt = (now - gLastJogRampMs) * 0.001f;
    gLastJogRampMs = now;
    float maxDelta = cfg.accelMmS2 * dt;

    float dvx = tvx - gJogCurVx;
    if (fabsf(dvx) <= maxDelta) gJogCurVx = tvx;
    else gJogCurVx += (dvx > 0 ? maxDelta : -maxDelta);

    float dvy = tvy - gJogCurVy;
    if (fabsf(dvy) <= maxDelta) gJogCurVy = tvy;
    else gJogCurVy += (dvy > 0 ? maxDelta : -maxDelta);

    applyDirectionalLimits(gJogCurVx, gJogCurVy, lim, cfg);
    motorX.setSpeed(gJogCurVx * cfg.stepsPerMm);
    motorY.setSpeed(gJogCurVy * cfg.stepsPerMm);
  }

  motorX.runSpeed();
  motorY.runSpeed();

  if (fabsf(gJogTargetVx) < 0.01f && fabsf(gJogTargetVy) < 0.01f &&
      fabsf(gJogCurVx) < 0.2f && fabsf(gJogCurVy) < 0.2f) {
    gJogCurVx = 0.0f;
    gJogCurVy = 0.0f;
    motorX.setSpeed(0);
    motorY.setSpeed(0);
    gState = ST_IDLE;
  }
}

void stepGotoState(const HardwareLimits &lim, const RobotConfig &cfg) {
  if (checkTargetBlockedByLimits(motorX.targetPosition(), motorY.targetPosition(), lim, cfg)) {
    setSolenoid(false, false);
    motorX.setCurrentPosition(motorX.currentPosition());
    motorY.setCurrentPosition(motorY.currentPosition());
    gState = ST_IDLE;
    setLastMsg("Movimiento detenido por limite de carrera");
    return;
  }

  motorX.run();
  motorY.run();

  if (motorX.distanceToGo() == 0 && motorY.distanceToGo() == 0) {
    gState = ST_IDLE;
    setLastMsg("Posicion alcanzada");
  }
}

void stepHomingState(const HardwareLimits &lim, const RobotConfig &cfg) {
  unsigned long now = millis();
  switch (gHomePhase) {
    case HM_WAIT_SOLENOID:
      if (now - gPhaseTimerMs >= SOLENOID_SETTLE_MS) {
        if (lim.xMin) {
          gHomePhase = HM_BACKOFF_X;
          motorX.moveTo(motorX.currentPosition() + mmToSteps(4.0f, cfg.stepsPerMm));
        } else {
          gHomePhase = HM_SEEK_X_FAST;
          motorX.setSpeed(-25.0f * cfg.stepsPerMm);
          motorX.setCurrentPosition(0);
        }
        gProgressPct = 10;
      }
      break;

    case HM_SEEK_X_FAST:
      if (lim.xMin) {
        motorX.setSpeed(0);
        motorX.setCurrentPosition(0);
        motorX.moveTo(mmToSteps(4.0f, cfg.stepsPerMm));
        gHomePhase = HM_BACKOFF_X;
        gProgressPct = 25;
      } else if (fabsf(stepsToMm(motorX.currentPosition(), cfg.stepsPerMm)) > cfg.widthMm + 150.0f) {
        executeEmergencyStop("Timeout homing X_MIN");
      } else {
        motorX.runSpeed();
      }
      break;

    case HM_BACKOFF_X:
      motorX.run();
      if (motorX.distanceToGo() == 0) {
        gHomePhase = HM_SEEK_X_SLOW;
        motorX.setSpeed(-8.0f * cfg.stepsPerMm);
      }
      break;

    case HM_SEEK_X_SLOW:
      if (lim.xMin) {
        motorX.setSpeed(0);
        motorX.setCurrentPosition(0);
        motorX.moveTo(mmToSteps(2.0f, cfg.stepsPerMm));
        gHomePhase = HM_RELEASE_X;
        gProgressPct = 45;
      } else {
        motorX.runSpeed();
      }
      break;

    case HM_RELEASE_X:
      motorX.run();
      if (motorX.distanceToGo() == 0) {
        motorX.setCurrentPosition(0);
        if (lim.yMin) {
          gHomePhase = HM_BACKOFF_Y;
          motorY.moveTo(motorY.currentPosition() + mmToSteps(4.0f, cfg.stepsPerMm));
        } else {
          gHomePhase = HM_SEEK_Y_FAST;
          motorY.setSpeed(-25.0f * cfg.stepsPerMm);
          motorY.setCurrentPosition(0);
        }
        gProgressPct = 55;
      }
      break;

    case HM_SEEK_Y_FAST:
      if (lim.yMin) {
        motorY.setSpeed(0);
        motorY.setCurrentPosition(0);
        motorY.moveTo(mmToSteps(4.0f, cfg.stepsPerMm));
        gHomePhase = HM_BACKOFF_Y;
        gProgressPct = 75;
      } else if (fabsf(stepsToMm(motorY.currentPosition(), cfg.stepsPerMm)) > cfg.heightMm + 150.0f) {
        executeEmergencyStop("Timeout homing Y_MIN");
      } else {
        motorY.runSpeed();
      }
      break;

    case HM_BACKOFF_Y:
      motorY.run();
      if (motorY.distanceToGo() == 0) {
        gHomePhase = HM_SEEK_Y_SLOW;
        motorY.setSpeed(-8.0f * cfg.stepsPerMm);
      }
      break;

    case HM_SEEK_Y_SLOW:
      if (lim.yMin) {
        motorY.setSpeed(0);
        motorY.setCurrentPosition(0);
        motorY.moveTo(mmToSteps(2.0f, cfg.stepsPerMm));
        gHomePhase = HM_RELEASE_Y;
        gProgressPct = 90;
      } else {
        motorY.runSpeed();
      }
      break;

    case HM_RELEASE_Y:
      motorY.run();
      if (motorY.distanceToGo() == 0) {
        motorY.setCurrentPosition(0);
        gHomed = true;
        gProgressPct = 100;
        gState = ST_IDLE;
        setLastMsg("Homing completado en (0, 0)");
      }
      break;
  }
}

void stepEraseState(const HardwareLimits &lim, const RobotConfig &cfg) {
  unsigned long now = millis();

  // Seguridad: si un final de carrera se dispara inesperadamente durante el borrado
  if ((gErasePhase == ER_SWEEP_MOVE || gErasePhase == ER_MOVE_START) &&
      checkTargetBlockedByLimits(motorX.targetPosition(), motorY.targetPosition(), lim, cfg)) {
    setSolenoid(false, false);
    motorX.setCurrentPosition(motorX.currentPosition());
    motorY.setCurrentPosition(motorY.currentPosition());
    gProgressPct = 0;
    gState = ST_IDLE;
    setLastMsg("Borrado detenido por final de carrera");
    return;
  }

  switch (gErasePhase) {
    case ER_LIFT_TO_START:
      setSolenoid(false, false);
      gPhaseTimerMs = now;
      gErasePhase = ER_WAIT_LIFT_START;
      break;

    case ER_WAIT_LIFT_START:
      if (now - gPhaseTimerMs >= SOLENOID_SETTLE_MS) {
        motorX.moveTo(mmToSteps(gEraseXMin, cfg.stepsPerMm));
        motorY.moveTo(mmToSteps(gEraseYMin, cfg.stepsPerMm));
        gErasePhase = ER_MOVE_START;
      }
      break;

    case ER_MOVE_START:
      motorX.run();
      motorY.run();
      if (motorX.distanceToGo() == 0 && motorY.distanceToGo() == 0) {
        setSolenoid(true, false);
        gPhaseTimerMs = now;
        gErasePhase = ER_WAIT_DROP;
      }
      break;

    case ER_DROP_SOLENOID:
      setSolenoid(true, false);
      gPhaseTimerMs = now;
      gErasePhase = ER_WAIT_DROP;
      break;

    case ER_WAIT_DROP:
      if (now - gPhaseTimerMs >= SOLENOID_SETTLE_MS) {
        gEraseAligningToEdge = true;
        float targetX = gEraseGoRight ? gEraseXMax : gEraseXMin;
        motorX.moveTo(mmToSteps(targetX, cfg.stepsPerMm));
        motorY.moveTo(mmToSteps(gEraseCurY, cfg.stepsPerMm));
        gErasePhase = ER_SWEEP_MOVE;
      }
      break;

    case ER_SWEEP_MOVE:
      motorX.run();
      motorY.run();
      if (motorX.distanceToGo() == 0 && motorY.distanceToGo() == 0) {
        if (gEraseAligningToEdge) {
          // Terminamos una pasada horizontal en gEraseCurY
          gEraseDonePasses++;
          uint32_t pct = (uint32_t)gEraseDonePasses * 95U / gEraseTotalPasses;
          if (pct > 95) pct = 95;
          gProgressPct = (uint8_t)pct;

          if (gEraseCurY >= gEraseYMax - 0.5f) {
            // Ultima pasada completada
            setSolenoid(false, false);
            gPhaseTimerMs = now;
            gErasePhase = ER_WAIT_LIFT_END;
            setLastMsg("Regresando al origen...");
          } else {
            // Avanzar en Y hacia la siguiente pasada
            float nextY = gEraseCurY + gEraseStep;
            if (nextY > gEraseYMax) nextY = gEraseYMax;
            gEraseCurY = nextY;
            gEraseGoRight = !gEraseGoRight;
            gEraseAligningToEdge = false;
            motorY.moveTo(mmToSteps(gEraseCurY, cfg.stepsPerMm));
          }
        } else {
          // Termino el avance en Y, ahora barrer en X
          gEraseAligningToEdge = true;
          float targetX = gEraseGoRight ? gEraseXMax : gEraseXMin;
          motorX.moveTo(mmToSteps(targetX, cfg.stepsPerMm));
        }
      }
      break;

    case ER_LIFT_END:
      setSolenoid(false, false);
      gPhaseTimerMs = now;
      gErasePhase = ER_WAIT_LIFT_END;
      break;

    case ER_WAIT_LIFT_END:
      if (now - gPhaseTimerMs >= SOLENOID_SETTLE_MS) {
        motorX.moveTo(0);
        motorY.moveTo(0);
        gErasePhase = ER_RETURN_ORIGIN;
      }
      break;

    case ER_RETURN_ORIGIN:
      motorX.run();
      motorY.run();
      if (motorX.distanceToGo() == 0 && motorY.distanceToGo() == 0) {
        gProgressPct = 100;
        gState = ST_IDLE;
        setLastMsg("Borrado completado");
      }
      break;
  }
}

void processCommand(const RobotCmd &cmd, const RobotConfig &cfg) {
  switch (cmd.type) {
    case CMD_STOP:
      executeEmergencyStop("Paro de emergencia ejecutado");
      break;

    case CMD_JOG: {
      if (gState != ST_IDLE && gState != ST_JOG) return;
      if (!gMotorsEnabled) setMotorsEnabled(true);
      float vx = cmd.x1;
      float vy = cmd.y1;
      if (vx > cfg.maxSpeedMmS) vx = cfg.maxSpeedMmS;
      if (vx < -cfg.maxSpeedMmS) vx = -cfg.maxSpeedMmS;
      if (vy > cfg.maxSpeedMmS) vy = cfg.maxSpeedMmS;
      if (vy < -cfg.maxSpeedMmS) vy = -cfg.maxSpeedMmS;
      gJogTargetVx = vx;
      gJogTargetVy = vy;
      gLastJogCmdMs = millis();
      if (gState == ST_IDLE && (fabsf(vx) > 0.05f || fabsf(vy) > 0.05f)) {
        gLastJogRampMs = millis();
        gState = ST_JOG;
        setLastMsg("Control manual activo");
      }
      break;
    }

    case CMD_GOTO:
      if (gState == ST_IDLE || gState == ST_JOG || gState == ST_PAUSED) {
        startGoto(cmd.x1, cmd.y1, cfg);
      }
      break;

    case CMD_HOME:
      if (gState == ST_IDLE || gState == ST_PAUSED) {
        startHoming();
      }
      break;

    case CMD_SET_ZERO:
      if (gState == ST_IDLE || gState == ST_PAUSED) {
        motorX.setCurrentPosition(0);
        motorY.setCurrentPosition(0);
        gHomed = true;
        setLastMsg("Origen (0, 0) fijado manualmente");
      }
      break;

    case CMD_ERASE:
      if (gState == ST_IDLE || gState == ST_PAUSED) {
        startErase(cmd, cfg);
      }
      break;

    case CMD_PAUSE:
      if (gState == ST_ERASE) {
        gPausedFromPhase = gErasePhase;
        gPausedSolenoidWasDown = gSolenoidDown;
        setSolenoid(false, false);
        gState = ST_PAUSED;
        setLastMsg("Borrado en pausa");
      } else if (gState == ST_GOTO || gState == ST_HOMING) {
        executeEmergencyStop("Rutina cancelada");
      }
      break;

    case CMD_RESUME:
      if (gState == ST_PAUSED) {
        if (!gMotorsEnabled) setMotorsEnabled(true);
        if (gPausedSolenoidWasDown) {
          setSolenoid(true, false);
          gPhaseTimerMs = millis();
          gErasePhase = ER_WAIT_DROP;
        } else {
          gErasePhase = gPausedFromPhase;
        }
        gState = ST_ERASE;
        setLastMsg("Reanudando borrado...");
      }
      break;

    case CMD_SOLENOID:
      if (gState == ST_IDLE || gState == ST_JOG || gState == ST_PAUSED) {
        setSolenoid(cmd.flag, false);
        setLastMsg(cmd.flag ? "Solenoide abajo (borrando)" : "Solenoide arriba (reposo)");
      }
      break;

    case CMD_MOTORS:
      if (gState == ST_IDLE || gState == ST_PAUSED) {
        setMotorsEnabled(cmd.flag);
        setLastMsg(cmd.flag ? "Motores energizados" : "Motores liberados");
      }
      break;

    case CMD_CHECK_DRIVERS:
      applyMotionConfig();
      setLastMsg((gDriverXOk && gDriverYOk) ? "Drivers TMC5160 OK (0x30)" : "Revisar SPI de drivers");
      break;

    case CMD_APPLY_CONFIG:
      applyMotionConfig();
      setLastMsg("Configuracion aplicada");
      break;

    default:
      break;
  }
}

void handleSerialConsole() {
  if (!Serial.available()) return;
  char c = (char)Serial.read();
  if (c == 'x' || c == 'X') {
    executeEmergencyStop("Paro por Serial");
  } else if (c == 's' || c == 'S') {
    char buf[640];
    buildStatusJson(buf, sizeof(buf));
    Serial.println(buf);
  }
}

// ============================================================================
// Setup y Loop Principal (Core 1)
// ============================================================================
void setup() {
  // Evitar pulso espurio en el rele del solenoide antes de todo
  digitalWrite(PIN_SOLENOIDE, SOLENOIDE_ARRIBA);
  pinMode(PIN_SOLENOIDE, OUTPUT);
  digitalWrite(PIN_SOLENOIDE, SOLENOIDE_ARRIBA);

  Serial.begin(115200);
  delay(300);
  Serial.println("\n==================================================");
  Serial.println("  Robot Borra-Pizarras - Firmware WiFi App v1.0");
  Serial.println("==================================================");

  pinMode(PIN_CS1, OUTPUT); digitalWrite(PIN_CS1, HIGH);
  pinMode(PIN_CS2, OUTPUT); digitalWrite(PIN_CS2, HIGH);
  pinMode(PIN_X_MIN, INPUT_PULLUP);
  pinMode(PIN_X_MAX, INPUT_PULLUP);
  pinMode(PIN_Y_MIN, INPUT_PULLUP);
  pinMode(PIN_Y_MAX, INPUT_PULLUP);

  memset(&gTel, 0, sizeof(gTel));
  gTel.state = ST_IDLE;
  strlcpy(gTel.lastMsg, "Inicializando...", sizeof(gTel.lastMsg));

  loadConfig();
  gCmdQueue = xQueueCreate(16, sizeof(RobotCmd));

  gMotorsEnabled = false;
  applyMotionConfig();
  motorX.setCurrentPosition(0);
  motorY.setCurrentPosition(0);

  if (!gDriverXOk || !gDriverYOk) {
    setLastMsg("Advertencia: driver TMC5160 sin respuesta 0x30");
  } else {
    setLastMsg("Listo. Esperando conexion de app");
  }

  setupWiFiNetwork();

  httpServer.on("/api/status", HTTP_GET, handleGetStatus);
  httpServer.on("/api/status", HTTP_OPTIONS, handleOptions);
  httpServer.on("/api/config", HTTP_GET, handleGetConfig);
  httpServer.on("/api/config", HTTP_POST, handlePostConfig);
  httpServer.on("/api/config", HTTP_OPTIONS, handleOptions);
  httpServer.on("/api/cmd", HTTP_POST, handlePostCmd);
  httpServer.on("/api/cmd", HTTP_OPTIONS, handleOptions);
  httpServer.begin();
  wsServer.begin();

  // Lanzar servidor HTTP + WebSocket en Core 0 para no interferir con los pulsos de motores en Core 1
  xTaskCreatePinnedToCore(
    commTask,
    "CommTask",
    8192,
    nullptr,
    1,
    nullptr,
    0
  );

  Serial.println("HTTP puerto 80 | WebSocket puerto 81 | Serial: 's'=estado, 'x'=paro");
}

void loop() {
  handleSerialConsole();
  RobotConfig cfg = getConfigCopy();

  if (gEmergencyStopFlag) {
    executeEmergencyStop("Paro de emergencia ejecutado");
  }

  RobotCmd cmd;
  while (xQueueReceive(gCmdQueue, &cmd, 0) == pdTRUE) {
    processCommand(cmd, cfg);
  }

  HardwareLimits lim = readAllLimits();

  switch (gState) {
    case ST_JOG:
      stepJogState(lim, cfg);
      break;
    case ST_GOTO:
      stepGotoState(lim, cfg);
      break;
    case ST_HOMING:
      stepHomingState(lim, cfg);
      break;
    case ST_ERASE:
      stepEraseState(lim, cfg);
      break;
    case ST_IDLE:
    case ST_PAUSED:
    case ST_ALARM:
    default:
      vTaskDelay(1);
      break;
  }

  static unsigned long lastSync = 0;
  unsigned long now = millis();
  if (now - lastSync >= 40) {
    lastSync = now;
    syncTelemetry(lim, cfg);
  }
}
