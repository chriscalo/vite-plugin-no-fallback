# vite-plugin-no-fallback

## What it does

Removes Vite's SPA fallback behavior, which serves `index.html` or a `404` any
time the Vite dev server isn't able to serve something. Instead, when the vite
dev server can't serve something, it merely falls through to the next middleware
in your server so that it can handle it any way it wants to. This makes the vite
dev server behave more like static file serving middleware, allowing later
middlewares to serve any requests that the vite dev server doesn't handle.


## Installation

``` sh
npm i --save-dev vite-plugin-no-fallback
```

The plugin is an ES module, uses Express 5 internally, and needs Node.js 24.14
or later (on Node.js 25, 25.4 or later).


## Usage

``` js
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { noFallback } from "vite-plugin-no-fallback";

export default defineConfig({
  plugins: [
    vue(),
    noFallback(),
  ],
});
```

**Project tier:** agent-merged. See [Project Tiers][project-tiers].

**Repository rules:** agents never turn off, weaken or bypass this repository’s
rules or settings. Only the owner turns a rule off, by hand, as the escape
hatch.

[project-tiers]: https://chriscalo.github.io/dev-skills/skills/dev-workflow/project-tiers
