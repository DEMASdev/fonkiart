// FedEx and DHL from Costa Rica to the United States: the published prices, the ONE place they live. Admin -> Orders
// reads them for each order's "From Costa Rica" estimates (src/lib/shipCost.js crEstimate, dhlEstimate). Admin only: no
// buyer's page uses this. FedEx's list first, then DHL's (Andy, 2026-12-15: "i want to know also using DHL from CR").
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

// ── DHL ────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Source: DHL Express Costa Rica, "Guía de Servicios y Tarifas de DHL Express 2026: Costa Rica" (Spanish, 30 pages):
//   https://mydhl.express.dhl/content/dam/downloads/cr/es/rate-guide/service_and_rate_guide_cr_es_2026.pdf
// Its date in force is NOT printed: every page is headed "2026", and the services table on page 6 reads "Actualizado:
// Octubre 2025". So this list carries the year, never an invented day.
//
// What was taken from it, page by page (each number checked against the page itself, not copied from anywhere else):
//   - page 6: from Costa Rica DHL exports by Express Worldwide, Express 9:00, 10:30 and 12:00, and nothing slower or
//     cheaper (no economy service). Page 26 prices 9:00, 10:30 and 12:00 as Express Worldwide PLUS $33.00, $21.00 and
//     $11.50, so Express Worldwide is DHL's best fitting price for a piece of art, and the only line here.
//   - page 23, "Zonas de Exportación": "Estados Unidos de América 2 / 3", with "Zone 2: Miami" and "Zone 3: Resto de
//     EE.UU.". Puerto Rico is zone 3. The US Virgin Islands, Guam, American Samoa and the Northern Mariana Islands are
//     zone 7, a column not taken here, so they get no estimate.
//   - pages 25 and 26, Express Worldwide, export, "Paquetes desde 0.5kg" (packages, not documents), zone 2 and zone 3
//     columns: every half kilo to 10 kg, every kilo from 11 to 30 kg, then 40, 50, 60 and 70 kg.
//   - page 26, "Por cada 0.5kg adicional" and "Por cada 1kg adicional": between the printed rows and above 70 kg, the
//     rate for each extra half kilo or kilo, ADDED to the row below (proven by the table itself: zone 3, 10 kg $390.00
//     + 2 x $7.30 = $404.60, its own 11 kg price; 30 kg $682.00 + 10 x $14.40 = $826.00, its own 40 kg price).
//   - page 26, the billed weight: "El peso facturable se redondea al 0.5kg más cercano para envíos de hasta 30kg y
//     después al kilogramo más cercano" (to the NEAREST half kilo up to 30 kg, then the nearest kilo). Page 15: the
//     volumetric weight is length x height x width in centimetres / 5,000; the greater of it and the real weight.
//   - page 26: "Las tarifas ... excluyen impuestos y aranceles, costo del despacho de aduanas, IVA y cargos
//     adicionales". The prices are BEFORE IVA (Costa Rica's VAT) and every other tax. Whether IVA applies to an
//     export, the guide does not say.
//   - page 21, "Cargos Adicionales", the ones a box can trigger by itself, with their figures: Pieza con Sobrepeso
//     $126.00 (a piece over 70 kg, real or volumetric, page 11), Pieza Excedida de Tamaño $23.00 (longest side over
//     100 cm or second longest over 80 cm, page 11), Pieza de Procesamiento Manual $23.00 (real weight 25 to 70 kg, or
//     a round or cylindrical piece, page 11), and Áreas Remotas, $0.70 a kilo with a minimum of $39.00.
// NOT in these figures, on purpose: the fuel surcharge (page 21 gives no figure; page 11: DHL sets it each MONTH from
// the price of jet fuel), the remote-area charge (which US addresses are remote, the guide does not say), the peak
// season and emergency charges ("Variable según el destino y el peso", no figure), and taxes. The screen names them.
//
// A new price list: add it as a new entry, never edit this one. An order's DHL figure, once kept, names the list it
// came from (`id`) and is never priced again by a newer one.
export const DHL_CR_RATES = {
  id: "dhl-cr-2026",
  name: "DHL Express 2026 Costa Rica price list",
  source: "https://mydhl.express.dhl/content/dam/downloads/cr/es/rate-guide/service_and_rate_guide_cr_es_2026.pdf",
  year: 2026,
  effective: null, // not printed in the guide (above)
  service: { name: "Express Worldwide", pages: "25-26" },
  zonesPage: 23,
  divisor: 5000,
  // Page 21. Remote area: per shipment, $0.70 a kilo, at least $39.00. The others: per piece, a fixed figure.
  area: { perKg: 0.70, min: 39, page: 21 },
  overweight: { usd: 126, overKg: 70, page: 21 },
  oversize: { usd: 23, longestCm: 100, secondCm: 80, page: 21 },
  handling: { usd: 23, fromKg: 25, toKg: 70, page: 21 },
  // Prices in US dollars, by zone. `upTo`: 0.5, 1.0, 1.5 ... 10 kg (20 prices, every half kilo). `kilos`: 11, 12 ...
  // 30 kg (20 prices). `tens`: 40, 50, 60, 70 kg. `half`: each extra half kilo between the whole kilos, 10.5 to 30 kg.
  // `perKg`: each extra kilo above a printed row, 31 to 70 kg, then above 70 kg (the 70 kg row plus), then above 300.
  zones: {
    2: {
      where: "Miami",
      upTo: [
        107.20, 121.30, 136.00, 150.70, 165.40, 178.10, 190.80, 203.50, 216.20, 228.90, // 0.5 - 5.0 kg (page 25)
        236.50, 244.10, 251.70, 259.30, 266.90, 274.50, 282.10, 289.70, 297.30, 304.90, // 5.5 - 10.0 kg (page 25)
      ],
      kilos: [
        320.90, 336.90, 352.90, 368.90, 384.90, 400.90, 416.90, 432.90, // 11 - 18 kg (page 25)
        448.90, 464.90, 480.10, 495.30, 510.50, 525.70, 540.90, 556.10, 571.30, 586.50, 601.70, 616.90, // 19 - 30 kg (page 26)
      ],
      tens: [760.90, 904.90, 1048.90, 1192.90], // 40, 50, 60, 70 kg (page 26)
      half: [{ from: 10.5, to: 20, usd: 8.00 }, { from: 20.5, to: 30, usd: 7.60 }],
      perKg: [{ from: 31, to: 70, usd: 14.40 }, { from: 71, to: 300, usd: 18.90 }, { from: 301, to: 3000, usd: 22.80 }],
    },
    3: {
      where: "the rest of the United States and Puerto Rico",
      upTo: [
        142.80, 169.00, 195.50, 222.00, 248.50, 263.60, 278.70, 293.80, 308.90, 324.00, // 0.5 - 5.0 kg (page 25)
        330.60, 337.20, 343.80, 350.40, 357.00, 363.60, 370.20, 376.80, 383.40, 390.00, // 5.5 - 10.0 kg (page 25)
      ],
      kilos: [
        404.60, 419.20, 433.80, 448.40, 463.00, 477.60, 492.20, 506.80, // 11 - 18 kg (page 25)
        521.40, 536.00, 550.60, 565.20, 579.80, 594.40, 609.00, 623.60, 638.20, 652.80, 667.40, 682.00, // 19 - 30 kg (page 26)
      ],
      tens: [826.00, 970.00, 1114.00, 1258.00], // 40, 50, 60, 70 kg (page 26)
      half: [{ from: 10.5, to: 20, usd: 7.30 }, { from: 20.5, to: 30, usd: 7.30 }],
      perKg: [{ from: 31, to: 70, usd: 14.40 }, { from: 71, to: 300, usd: 21.40 }, { from: 301, to: 3000, usd: 27.40 }],
    },
  },
};
