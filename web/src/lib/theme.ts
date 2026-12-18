// Shared by the root layout (server) and ThemeToggle (client). It must not be a "use client"
// module: a server component importing a string from one would get a client reference, not the string.

export type Theme = "light" | "dark";

export const THEME_STORAGE_KEY = "benbow-books:theme";

/**
 * Runs inline in <head> before first paint, so a saved choice never flashes the other theme.
 * With no saved choice it follows the device setting, including live changes. Dependency-free.
 */
export const themeScript = `(function(){try{var k=${JSON.stringify(THEME_STORAGE_KEY)},d=document.documentElement,m=matchMedia("(prefers-color-scheme: dark)");function a(){var s=null;try{s=localStorage.getItem(k)}catch(e){}var t=s==="light"||s==="dark"?s:m.matches?"dark":"light";d.setAttribute("data-theme",t)}a();m.addEventListener("change",a)}catch(e){}})()`;
