import { describe, expect, it } from "vitest";
import { intervalText, parseTemperature, rangeText, temperatureText } from "./model";

describe("temperatures", () => {
  it("reads typed degrees as tenths without floats", () => {
    expect(parseTemperature("4")).toEqual({ deci: 40 });
    expect(parseTemperature("-18.5")).toEqual({ deci: -185 });
    expect(parseTemperature("−18.5")).toEqual({ deci: -185 });
    expect(parseTemperature("+3,2")).toEqual({ deci: 32 });
    expect(parseTemperature(" 2.7 °C ")).toEqual({ deci: 27 });
    expect(parseTemperature("-0")).toEqual({ deci: 0 });
  });

  it("refuses what is not a reading", () => {
    expect(parseTemperature("")).toHaveProperty("error");
    expect(parseTemperature("4.25")).toHaveProperty("error");
    expect(parseTemperature("abc")).toHaveProperty("error");
    expect(parseTemperature("-45")).toEqual({ error: "Below −40 °C — check the reading" });
    expect(parseTemperature("61")).toEqual({ error: "Above 60 °C — check the reading" });
  });

  it("shows tenths as field text and ranges as words", () => {
    expect(temperatureText(-185)).toBe("-18.5");
    expect(temperatureText(40)).toBe("4.0");
    expect(temperatureText(-5)).toBe("-0.5");
    expect(rangeText(0, 50)).toBe("0.0 °C to 5.0 °C");
    expect(rangeText(-400, -180)).toBe("−18.0 °C or colder");
  });

  it("names the logging interval", () => {
    expect(intervalText(240)).toBe("every 4 hours");
    expect(intervalText(30)).toBe("every 30 minutes");
    expect(intervalText(90)).toBe("every 1 hour 30 minutes");
    expect(intervalText(60)).toBe("every 1 hour");
  });
});
