// @ts-nocheck
document.addEventListener("click", function (event) {
  var target = /** @type {any} */ (event.target);
  var el = target && target.closest ? target.closest("#units-us, #units-metric") : null;
  if (!el) return;
  var next = el.id === "units-metric" ? "metric" : "us";
  /** @type {any} */ (window).__earlyUnit = next;
  var us = document.getElementById("units-us");
  var metric = document.getElementById("units-metric");
  if (us) us.setAttribute("aria-pressed", next === "us" ? "true" : "false");
  if (metric) metric.setAttribute("aria-pressed", next === "metric" ? "true" : "false");
}, true);
