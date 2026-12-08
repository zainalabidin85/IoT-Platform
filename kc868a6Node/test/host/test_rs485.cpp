// g++ -std=c++11 -Wall -Wextra -o /tmp/t test/host/test_rs485.cpp && /tmp/t
#include "../../src/rs485_sensors.h"
#include <stdio.h>
static int fails = 0;
#define NEAR(a, b) do { if (!(fabsf((a) - (b)) < 0.01f)) { printf("line %d: %f != %f\n", __LINE__, (double)(a), (double)(b)); fails++; } } while (0)
#define OK(c) do { if (!(c)) { printf("line %d: %s\n", __LINE__, #c); fails++; } } while (0)
int main() {
  Rs485Cal c; Rs485Reading r;
  { uint16_t g[] = {655, 0xFFF6}; OK(rs485Decode(RS485_TH, g, c, r)); NEAR(r.v[0], 65.5f); NEAR(r.v[1], -1.0f); }
  c.offset[RS485_TH][1] = 0.5f;
  { uint16_t g[] = {655, 250}; rs485Decode(RS485_TH, g, c, r); NEAR(r.v[1], 25.5f); NEAR(r.v[0], 65.5f); }
  { uint16_t g[] = {500, 251, 40000}; rs485Decode(RS485_CO2, g, c, r); NEAR(r.v[1], 25.1f); NEAR(r.v[2], 40000.f); }
  { uint16_t g[] = {9999, 14130}; rs485Decode(RS485_EC, g, c, r); NEAR(r.v[0], 1.413f); OK(fabsf(r.v[0] - 1.413f) < 0.0005f); OK(isnan(r.v[1])); }
  OK(r.ecCalReg == 9999);
  { Rs485Cal c44; c44.ecRange44k = true; uint16_t g[] = {12880, 66}; rs485Decode(RS485_EC, g, c44, r); OK(fabsf(r.v[0] - 0.066f) < 0.0005f); OK(r.ecCalReg == 12880); }
  { Rs485Cal c44; c44.ecRange44k = true; uint16_t g[] = {0, 25}; rs485Decode(RS485_TH, g, c44, r); NEAR(r.v[1], 2.5f); }
  { Rs485Cal cg; cg.ecRange44k = true; cg.ecGain = 1.5f; cg.offset[RS485_EC][0] = 0.02f;
    uint16_t g[] = {264, 1400}; rs485Decode(RS485_EC, g, cg, r);
    OK(fabsf(r.ecRaw - 1.4f) < 0.0005f); OK(fabsf(r.v[0] - 2.12f) < 0.0005f); }
  { uint16_t g[] = {0xFFFB, 68}; rs485Decode(RS485_PH, g, c, r); NEAR(r.v[0], -0.5f); NEAR(r.v[1], 6.8f); }
  { uint16_t g[] = {10, 20, 30}; rs485Decode(RS485_NPK, g, c, r); NEAR(r.v[0], 10.f); NEAR(r.v[2], 30.f); }
  { uint16_t g[] = {7, 2, 100}; OK(rs485Decode(RS485_LEVEL, g, c, r)); NEAR(r.levelCm, 100.f); NEAR(r.v[0], 50.f); }
  { uint16_t g[] = {7, 2, 900}; rs485Decode(RS485_LEVEL, g, c, r); NEAR(r.v[0], 100.f); }
  { uint16_t g[] = {7, 2, 0xFFFF}; rs485Decode(RS485_LEVEL, g, c, r); NEAR(r.v[0], 0.f); }
  { uint16_t g[] = {99, 0, 5}; OK(!rs485Decode(RS485_LEVEL, g, c, r)); OK(!r.valid && isnan(r.v[0]) && r.levelUnit == 99); }
  { uint16_t g[] = {0, 0, 0}; OK(!rs485Decode(RS485_NONE, g, c, r)); }
  Rs485Type t;
  for (int i = 0; i < RS485_TYPE_COUNT; i++) { OK(rs485TypeFromStr(RS485_DEFS[i].id, t) && t == i); 
    OK(RS485_DEFS[i].name);
    for (auto& f : RS485_DEFS[i].fields) if (f.key) { OK(f.reg < RS485_DEFS[i].regCount); OK(f.label && f.unit && strlen(f.label) <= 6); } }
  OK(!rs485TypeFromStr("bad", t));
  printf(fails ? "FAILED %d\n" : "all passed\n", fails); return fails != 0;
}
