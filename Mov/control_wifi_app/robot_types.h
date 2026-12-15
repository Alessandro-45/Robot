#pragma once
#include <Arduino.h>

struct RobotConfig {
  char staSsid[64];
  char staPass[64];
  char apSsid[32];
  char apPass[32];
  float widthMm;
  float heightMm;
  float stepsPerMm;
  float maxSpeedMmS;
  float accelMmS2;
  uint16_t currentMa;
  float eraseStepMm;
  bool invertX;
  bool invertY;
  bool softLimits;
};

enum RobotState : uint8_t {
  ST_IDLE = 0,
  ST_JOG,
  ST_GOTO,
  ST_HOMING,
  ST_ERASE,
  ST_PAUSED,
  ST_ALARM
};

struct TelemetrySnapshot {
  RobotState state;
  float xMm;
  float yMm;
  bool solenoidDown;
  bool motorsEnabled;
  bool homed;
  bool driverXOk;
  bool driverYOk;
  bool limXMin;
  bool limXMax;
  bool limYMin;
  bool limYMax;
  uint8_t progressPct;
  bool staConnected;
  char staIp[20];
  char apIp[20];
  char lastMsg[64];
};

enum CmdType : uint8_t {
  CMD_NONE = 0,
  CMD_JOG,
  CMD_GOTO,
  CMD_HOME,
  CMD_SET_ZERO,
  CMD_ERASE,
  CMD_PAUSE,
  CMD_RESUME,
  CMD_STOP,
  CMD_SOLENOID,
  CMD_MOTORS,
  CMD_CHECK_DRIVERS,
  CMD_APPLY_CONFIG
};

struct RobotCmd {
  CmdType type;
  float x1;
  float y1;
  float x2;
  float y2;
  float step;
  bool flag;
};

struct HardwareLimits {
  bool xMin;
  bool xMax;
  bool yMin;
  bool yMax;
};
