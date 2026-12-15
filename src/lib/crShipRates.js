// FedEx from Costa Rica to the United States: the published prices, the ONE place they live. Admin -> Orders reads them
// for each order's "From Costa Rica" estimate (src/lib/shipCost.js crEstimate). Admin only: no buyer's page uses this.
//
// Source: FedEx Costa Rica, "Tarifas 2026" (Spanish, version V.080326, 32 pages):
//   https://www.fedex.com/content/dam/fedex/international/rates/fedex-rates-all-es-cr-2026.pdf
// In force from January 5, 2026 ("entrarán en vigencia el 5 de enero de 2026", page 2; the note under every price table:
// "efectivas a partir 5 de enero de 2026 y sustituyen las tarifas publicadas el 6 de enero de 2025").
//
// What was taken from it, page by page (each number checked against the page itself, not copied from anywhere else):
//   - page 8, the row "US Estados Unidos": FedEx International Priority and International Economy ("OTROS
//     SERVICIOS") price the United States in ZONE B. Puerto Rico and the other territories are other zones, so they get
//     no estimate here.
//   - page 11, International Priority, "Envíos en otro tipo de embalaje" (a box of your own), zone B column.
//   - page 13, International Economy, the same table, zone B column.
//   - pages 11 and 13, "Por kg adicional": above 20.5 kg the price is that rate TIMES THE WHOLE billed weight (proven
//     by the table itself: on page 13 every zone's 21-44 rate times 21 equals its own 20.5 kg price, e.g. zone B
//     11.30 x 21 = 237.30).
//   - pages 30 and 31, the billed weight: the greater of the real weight and the dimensional weight; dimensional =
//     length x width x height in centimetres / 5,000, rounded UP to the next whole kilo ("Redondea las fracciones
//     hacia el siguiente dígito entero"). The note under each table: "Las fracciones de kilo se redondearán al peso
//     inmediato superior", so the real weight goes up to the next weight in the table.
// NOT in these figures, on purpose: the fuel surcharge (page 22: it changes every week with the price of jet fuel, and
// no percentage is printed), the out-of-delivery-area surcharge (page 21: $4 to $45 by "Nivel" A, B or C, and the
// level of each US ZIP is not published with it), and declared value. The screen says "before fuel and area
// surcharge" wherever an estimate shows.
//
// A new price list: add it as a new entry, never edit this one. An order's figure, once kept, names the list it came
// from (`id`) and is never priced again by a newer one.
export const CR_RATES = {
  id: "fedex-cr-2026-01-05",
  name: "FedEx 2026 Costa Rica price list",
  source: "https://www.fedex.com/content/dam/fedex/international/rates/fedex-rates-all-es-cr-2026.pdf",
  effective: "2026-01-05",
  zone: "B",
  // Page 21: FedEx's out-of-delivery-area surcharge, $4 to $45 by "Nivel" A, B or C. Which level a US ZIP is, the list
  // does not say, so the screen states the range ("up to $45"), never one figure. The fuel surcharge has no printed
  // figure at all (page 22: weekly), so it is named, never priced.
  area: { from: 4, upTo: 45, page: 21 },
  divisor: 5000,
  // Prices in US dollars. `upTo`: the zone B price for 0.5, 1.0, 1.5 ... 20.5 kg, in that order (41 prices, every
  // half kilo). `perKg`: above 20.5 kg, the rate for each kilo of the whole billed weight, by band.
  services: {
    economy: {
      name: "International Economy",
      page: 13,
      upTo: [
        79.60, 87.90, 96.20, 104.50, 112.80, 119.20, 125.60, 132.00, 138.40, 144.80, // 0.5 - 5.0 kg
        151.50, 158.20, 164.90, 171.60, 178.30, 185.00, 191.70, 198.40, 205.10, 211.80, // 5.5 - 10.0 kg
        213.90, 216.00, 218.10, 220.20, 222.30, 224.40, 226.50, 228.60, 230.70, 232.80, // 10.5 - 15.0 kg
        234.90, 237.00, 237.30, 237.30, 237.30, 237.30, 237.30, 237.30, 237.30, 237.30, // 15.5 - 20.0 kg
        237.30, // 20.5 kg
      ],
      perKg: [{ from: 21, to: 44, usd: 11.30 }, { from: 45, to: 70, usd: 10.20 }, { from: 71, to: null, usd: 10.10 }],
    },
    priority: {
      name: "International Priority",
      page: 11,
      upTo: [
        95.10, 104.90, 114.70, 124.50, 134.30, 142.50, 150.70, 158.90, 167.10, 175.30, // 0.5 - 5.0 kg
        182.40, 189.50, 196.60, 203.70, 210.80, 217.90, 225.00, 232.10, 239.20, 246.30, // 5.5 - 10.0 kg
        248.60, 250.90, 253.20, 255.50, 257.80, 260.10, 262.40, 264.70, 267.00, 269.30, // 10.5 - 15.0 kg
        271.60, 273.90, 276.20, 278.50, 280.80, 283.10, 285.40, 287.70, 290.00, 292.30, // 15.5 - 20.0 kg
        294.60, // 20.5 kg
      ],
      perKg: [{ from: 21, to: 44, usd: 14.10 }, { from: 45, to: 70, usd: 12.00 }, { from: 71, to: null, usd: 11.90 }],
    },
  },
};
