// Applies the saved theme and density before the first paint (docs/05-design-system.md §3).
// Loaded synchronously from <head>; kept tiny and same-origin. See src/lib/preferences.ts.
(function () {
  try {
    var root = document.documentElement;
    var media = window.matchMedia("(prefers-color-scheme: dark)");
    var apply = function () {
      var saved = localStorage.getItem("supershop.theme");
      var mode = saved === "light" || saved === "dark" ? saved : media.matches ? "dark" : "light";
      root.setAttribute("data-theme", mode);
    };
    apply();
    media.addEventListener("change", apply);
    if (localStorage.getItem("supershop.density") === "compact") {
      root.setAttribute("data-density", "compact");
    }
  } catch {
    document.documentElement.setAttribute("data-theme", "light");
  }
})();
