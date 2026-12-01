"use strict";
// Match the runtime theme before loading HISUI. Paths resolve in both source and installed capability roots.
var exampleParams = new URLSearchParams(location.search);
window.HISUIStyleCode = exampleParams.get("theme") === "vben" ? "vben" : "pure";
window.HISUITheme = window.HISUIStyleCode === "vben" ? "bgseablue" : "";
document.documentElement.dataset.skin = window.HISUIStyleCode;
var themeLink = document.createElement("link");
themeLink.rel = "stylesheet";
themeLink.href = "../../../../vendor/hisui/dist/css/hisui." + window.HISUIStyleCode + ".css";
document.head.appendChild(themeLink);
