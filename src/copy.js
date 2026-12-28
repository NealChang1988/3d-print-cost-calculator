/** Fixed English copy. v1 is English only. */

export const TOOL_HOME = "3D Print Cost Calculator";
export const TOOL_SYNONYM = "3D Printing Cost Examples";
export const TOOL_PRICE = "3D Printing Price Calculator";
export const TOOL_DENSITY = "Filament Density Chart";
export const TOOL_DENSITY_TITLE = "Filament Density Chart (PLA, ABS, PETG, TPU, and more)";
export const TOOL_GRIDFINITY = "Gridfinity Generator";
export const TOOL_GRIDFINITY_TITLE = "Free Gridfinity Generator (STL & 3MF Bin / Baseplate)";
export const TOOL_STL = "STL Repair Tool";
export const TOOL_STL_TITLE = "Free Online STL Repair Tool (Local Browser, No Upload)";

export const HOME_DESCRIPTION =
  "Estimate the cost of one 3D print from material, print time, and electricity, then see a suggested price from markup or margin.";

export const SYNONYM_DESCRIPTION =
  "Estimate 3D printing cost for one part from filament or resin, watts, and your electricity price. Markup and margin stay separate.";

export const PRICE_DESCRIPTION =
  "Estimate a selling price for a 3D print from a cost you already know, or from material and print time. Markup and margin are shown separately. This is an estimate, not financial advice.";

export const DENSITY_DESCRIPTION =
  "Typical PLA, ABS, PETG, and TPU filament densities, plus more materials copied from manufacturer datasheets, and a volume-to-weight converter. Values vary by product.";

export const GRIDFINITY_DESCRIPTION =
  "Generate a Gridfinity bin or baseplate in the browser, preview the mesh, and download a binary STL or 3MF. No file is uploaded.";

export const STL_DESCRIPTION =
  "Repair a binary or ASCII STL in the browser, fill holes, unify normals, and download a binary STL. Files stay on this device.";

export const LEDE =
  "Estimate the cost of one 3D print, then turn that cost into a suggested price.";

export const SYNONYM_LEDE =
  "Walk through five practice costs, then type your own filament or resin job into the same calculator.";

export const SYNONYM_INTRO =
  "The prices in these examples are made up so each line can be checked by hand. They are not shop prices or a quote.";

export const HOME_EXAMPLES_LINK = "See 5 worked cost examples (filament and resin)";

export const PRICE_LEDE =
  "Estimate a selling price per part from a cost you already know, or from material and print time, with markup and margin side by side.";

export const DENSITY_LEDE =
  "Look up typical PLA, ABS, PETG, and TPU densities, plus more filaments in the table, and convert a volume to a weight or a weight to a volume.";

export const GRIDFINITY_LEDE =
  "Set the grid, height, and wall, preview the bin or baseplate, then download a binary STL or 3MF.";

export const STL_LEDE =
  "Open a local STL, check holes and normals, repair the mesh, and download a binary STL. Nothing is uploaded.";

export const PRICE_ALSO = "Turn a cost into a selling price";

export const HOW_PRICE = [
  "Choose I already know the cost or Calculate the cost first, then fill in Cost or the cost fields.",
  "Enter Markup percent and Margin percent. Both selling prices are shown.",
  "Press Copy quote summary, Copy result link, or Print when you want to keep the numbers.",
];

export const HOW_DENSITY = [
  "Pick a row in the table, or choose Enter my own density and type the number.",
  "Enter Volume to see Weight, or enter Weight to see Volume.",
  "Press Copy result summary or Copy result link when you want to keep the numbers.",
];

export const PRICE_LIMITS =
  "Cost must be greater than 0. Markup percent is from 0 to 1,000. Margin percent is from 0 to 90. Fee percent, if you type one, is from 0 to 90. Number of parts is a whole number from 1 to 10,000. Currency changes the symbol only. Amounts are not converted.";

export const DENSITY_LIMITS =
  "Density is from 0.1 to 5 g/cm³. Volume is from 0.01 to 500,000 cm³. Weight is from 0.01 g to 500,000 g.";

export const PRIVACY = "Your numbers stay in this browser.";

export const FAQ_NUMBERS =
  "Your numbers stay in this browser. We count page visits, but never the numbers you type.";

export const DISCLAIMER =
  "This is an estimate from the numbers you entered. It is not financial, tax, or legal advice. The suggested price is only a simple figure calculated from your cost. It is not a price you have to charge.";

export const MARKUP_NOTE =
  "Markup adds a percent on top of cost. 50% markup means the price is cost × 1.5.";

export const MARGIN_NOTE =
  "Margin is the share of the selling price you keep. 40% margin means the price is cost ÷ 0.6.";

export const HOW_TIME =
  "Paste Print time, or type Hours and Minutes, then enter Power (W) and Electricity price.";

export const HOW_KEEP =
  "Press Copy quote summary, Copy result link, or Print when you want to keep the numbers.";

export const SLICER_HINT =
  "A slicer is the program that turns a 3D file into printer instructions. Paste the weight and the time it shows.";

export function slicerHint(mode) {
  if (mode === "resin") {
    return "A slicer is the program that turns a 3D file into printer instructions. Paste the volume and the time it shows.";
  }
  return SLICER_HINT;
}

export const KWH_HINT =
  "A kWh (kilowatt-hour) is one kilowatt used for one hour. Enter the price of one kWh.";

export const WATT_HINT =
  "Watts (W) measure how much electricity the printer draws while it runs.";

export const FAILURE_HINT =
  "Out of 100 prints, this is how many fail. The successful prints share that cost. Enter a percent from 0 to 80.";

export const WEAR_HINT =
  "Machine wear is the machine price divided by the hours you expect it to print, times this job's hours.";

export const TIME_HINT = "Enter a time like 5h 23m, 5:23, 23m 12s, 1d 2h, or 05:23:00.";

export const PRICE_HINT =
  "You can paste a symbol, such as $22.99. The symbol is not a currency conversion.";

export const CURRENCY_HINT =
  "This only changes the symbol and how amounts are written. Amounts are not converted.";

export const EMPTY_RESULT =
  "Enter the missing items. Nothing is calculated until they are filled in.";

export const FEEDBACK_EMAIL = "alan.chang198807@gmail.com";

const MATERIAL_LABELS = {
  filament: {
    price: "Spool price",
    pack: "Spool weight",
    usage: "Print weight",
  },
  resin: {
    price: "Bottle price",
    pack: "Bottle volume",
    usage: "Print volume",
  },
};

export function materialLabels(mode) {
  return MATERIAL_LABELS[mode] || MATERIAL_LABELS.filament;
}

export function howMaterial(mode) {
  const labels = materialLabels(mode);
  return `Choose Filament or Resin, then fill in ${labels.price}, ${labels.pack}, and ${labels.usage}.`;
}
