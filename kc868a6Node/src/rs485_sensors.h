// RS485 (Modbus RTU) sensor tables and decoding for the KC868-A6.
// Register maps are the ones used by rs485Node. No Arduino dependency, so it
// can be tested on the PC: see test/host/test_rs485.cpp.
//
// One sensor is wired at a time: all supported sensors ship with slave ID 1.
// To add one: add an enum value and a matching row in RS485_DEFS, then its
// decode case if the registers are not plain scaled values.
#pragma once
#include <math.h>
#include <stdint.h>
#include <string.h>

enum Rs485Type : uint8_t {
  RS485_NONE = 0, RS485_TH, RS485_CO2, RS485_EC, RS485_PH, RS485_NPK, RS485_LEVEL, RS485_TYPE_COUNT
};

static const uint8_t RS485_MAX_FIELDS = 3;

struct Rs485Field {
  const char* key;       // JSON / telemetry key (same names as rs485Node); nullptr = unused
  const char* nvs;       // NVS key of the calibration offset
  uint8_t     reg;       // index into the registers read
  float       scale;
  bool        isSigned;
  uint8_t     decimals;
};

struct Rs485Def {
  const char* id;
  uint32_t    baud;
  uint16_t    startReg;
  uint8_t     regCount;
  Rs485Field  fields[RS485_MAX_FIELDS];
};

static const Rs485Def RS485_DEFS[RS485_TYPE_COUNT] = {
  { "none", 4800, 0x0000, 0, {} },
  // CWT-TH03S-H
  { "th", 4800, 0x0000, 2, {
      { "humidity_percent", "o_hum", 0, 0.1f, false, 1 },
      { "temp_c",           "o_tmp", 1, 0.1f, true,  1 } } },
  // CWT CO2 + temperature + humidity
  { "co2", 4800, 0x0000, 3, {
      { "co2_humidity_percent", "o_co2h", 0, 0.1f, false, 1 },
      { "co2_temp_c",           "o_co2t", 1, 0.1f, true,  1 },
      { "co2_ppm",              "o_co2",  2, 1.0f, false, 0 } } },
  // CWT-BL EC/TDS: register 0 is the calibration solution, unused here
  { "ec", 9600, 0x0000, 2, {
      { "ec_tds_value", "o_ec", 1, 0.1f, false, 1 } } },
  // CWT-BL pH
  { "ph", 9600, 0x0000, 2, {
      { "ph_temp_c", "o_pht", 0, 0.1f, true,  1 },
      { "ph_value",  "o_ph",  1, 0.1f, false, 2 } } },
  // RS-NPK-N01-TR, mg/kg
  { "npk", 4800, 0x001E, 3, {
      { "npk_n", "o_n", 0, 1.0f, false, 0 },
      { "npk_p", "o_p", 1, 1.0f, false, 0 },
      { "npk_k", "o_k", 2, 1.0f, false, 0 } } },
  // Hydrostatic level: 0x0002 unit, 0x0003 decimals, 0x0004 reading (int16).
  // ASSUMED generic map, as in rs485Node: not confirmed on hardware.
  { "level", 9600, 0x0002, 3, {
      { "level_percent", nullptr, 2, 1.0f, true, 1 } } },
};

struct Rs485Cal {
  float offset[RS485_TYPE_COUNT][RS485_MAX_FIELDS] = {};
  float levelEmptyCm = 0.0f;     // reads as 0 %
  float levelFullCm  = 200.0f;   // reads as 100 % (2 m probe)
};

struct Rs485Reading {
  Rs485Type type  = RS485_NONE;
  bool      valid = false;
  uint8_t   error = 0;           // last Modbus result, 0 = OK
  float     v[RS485_MAX_FIELDS] = { NAN, NAN, NAN };
  float     levelCm = NAN;
  uint16_t  levelUnit = 0, levelDecimals = 0;
  int16_t   levelRaw = 0;
};

static inline bool rs485TypeFromStr(const char* s, Rs485Type& out) {
  for (uint8_t i = 0; i < RS485_TYPE_COUNT; i++)
    if (!strcmp(s, RS485_DEFS[i].id)) { out = (Rs485Type)i; return true; }
  return false;
}

static inline bool rs485LevelToCm(uint16_t unit, float value, float& cm) {
  static const float K[] = { 101971.6f /*MPa*/, 10.19716f /*kPa*/, 0.0101972f /*Pa*/, 1019.716f /*bar*/,
                             1.019716f /*mbar*/, 1000.0f /*kg/cm2*/, 70.307f /*psi*/, 100.0f /*mH2O*/, 0.1f /*mmH2O*/ };
  if (unit >= sizeof(K) / sizeof(K[0])) return false;
  cm = value * K[unit];
  return true;
}

// Fills out.v / out.valid from the registers of one successful read.
static inline bool rs485Decode(Rs485Type t, const uint16_t* regs, const Rs485Cal& cal, Rs485Reading& out) {
  out = Rs485Reading();
  out.type = t;
  if (t == RS485_NONE || t >= RS485_TYPE_COUNT) return false;

  if (t == RS485_LEVEL) {
    out.levelUnit     = regs[0];
    out.levelDecimals = regs[1];
    out.levelRaw      = (int16_t)regs[2];
    const float value = out.levelRaw / powf(10.0f, regs[1] > 3 ? 3 : regs[1]);
    const float span  = cal.levelFullCm - cal.levelEmptyCm;
    if (span <= 0 || !rs485LevelToCm(out.levelUnit, value, out.levelCm)) return false;
    float pct = (out.levelCm - cal.levelEmptyCm) / span * 100.0f;
    out.v[0] = pct < 0 ? 0 : (pct > 100 ? 100 : pct);
    return out.valid = true;
  }

  const Rs485Def& d = RS485_DEFS[t];
  for (uint8_t i = 0; i < RS485_MAX_FIELDS && d.fields[i].key; i++) {
    const Rs485Field& f = d.fields[i];
    const float raw = f.isSigned ? (float)(int16_t)regs[f.reg] : (float)regs[f.reg];
    out.v[i] = raw * f.scale + cal.offset[t][i];
  }
  return out.valid = true;
}
