/**
 * Settings applied before first paint by an inline <head> script, so the page never flashes the
 * wrong theme or the wide sidebar. This is a plain module (no "use client") on purpose: the root
 * layout is a server component, and importing these strings from a client module would hand it a
 * client-reference stub instead of the text.
 */
export const THEME_KEY = "gc-theme";
export const SIDEBAR_KEY = "gc-sidebar";

export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_KEY}");if(t!=="light"&&t!=="dark"){t=window.matchMedia("(prefers-color-scheme: light)").matches?"light":"dark"}document.documentElement.setAttribute("data-theme",t)}catch(e){document.documentElement.setAttribute("data-theme","dark")}})();`;

export const SIDEBAR_SCRIPT = `(function(){try{document.documentElement.dataset.sidebar=localStorage.getItem("${SIDEBAR_KEY}")==="collapsed"?"collapsed":"expanded"}catch(e){document.documentElement.dataset.sidebar="expanded"}})();`;

export const BOOT_SCRIPT = THEME_SCRIPT + SIDEBAR_SCRIPT;
