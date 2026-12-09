// The ONE rule for what a piece sells for, used by the server (api/_lib/artworks.js artPrice), the
// cart and checkout totals, every price the shop shows, and the Admin form.
//   A sale price counts only when it is above 0 AND lower than the price (when a price is set).
//   Otherwise the piece sells at its price. No amount above 0 at all = "Price on request" (null).
// Before this, the server took any sale price above 0 (so a sale price HIGHER than the price was
// charged at the higher figure), and the browser took any sale price that was not empty (so a
// negative one was counted by the browser and ignored by the server: a wrong total on screen).

const amount = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

// The price, when it is an amount above zero, else null.
export const priceOf = (item) => amount(item?.price);

// The sale price, when it counts, else null.
export function saleOf(item) {
  const sale = amount(item?.salePrice);
  if (sale === null) return null;
  const price = amount(item?.price);
  return price !== null && sale >= price ? null : sale;
}

// What the shop sells the piece for: the sale price when it counts, else the price, else null.
export const sellPrice = (item) => saleOf(item) ?? priceOf(item);

const blank = (v) => v === null || v === undefined || v === "" || v === 0; // 0 as a stored number shows as an empty box
// The Admin form's check: the words to show when the prices cannot be saved, else null.
export function priceProblem(form) {
  const price = form?.price, sale = form?.salePrice;
  if (!blank(price) && amount(price) === null) return "The price must be more than 0.";
  if (blank(sale)) return null;
  if (amount(sale) === null) return "The sale price must be more than 0. Leave it empty if the piece is not on sale.";
  if (amount(price) === null) return "Enter the price first. The sale price must be lower than the price.";
  if (amount(sale) >= amount(price)) return "The sale price must be lower than the price.";
  return null;
}
