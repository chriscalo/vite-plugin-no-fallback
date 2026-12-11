import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { noFallback } from "vite-plugin-no-fallback";

const root = fileURLToPath(new URL("fixtures/root", import.meta.url));

// What the responses are checked against.
const MIDDLEWARE_MODE_ERROR = /only works in middlewareMode/;
const HTML_CONTENT_TYPE = /^text\/html/;
const HOME_PAGE_BODY = /<body>home<\/body>/;
const ABOUT_PAGE_BODY = /<body>about<\/body>/;
const TRANSFORMED_ROOT = /<!-- transformed \/ -->/;
const TRANSFORMED_ABOUT_WITH_QUERY = /<!-- transformed \/about\/\?tab=team -->/;

// A stand-in for the parts of Vite's dev server the plugin uses: its config,
// its connect middleware stack, and transformIndexHtml().
function fakeViteServer({ middlewareMode = true, headers } = {}) {
  const stack = [];
  return {
    config: { root, server: { middlewareMode, headers } },
    middlewares: {
      stack,
      use(handle) {
        stack.push({ route: "", handle });
        return this;
      },
    },
    async transformIndexHtml(url, html, originalUrl) {
      return html.replace("</head>", `<!-- transformed ${url} --></head>`);
    },
  };
}

// Sets up the plugin the way Vite does: configureServer() first, then Vite's
// own middlewares, then the hook configureServer() returned.
function setUpPlugin(options) {
  const server = fakeViteServer(options);
  const postHook = noFallback().configureServer(server);
  server.middlewares.use(function viteServeStaticMiddleware(req, res, next) {
    next();
  });
  server.middlewares.use(function viteSpaFallbackMiddleware(req, res) {
    res.end("spa fallback");
  });
  server.middlewares.use(function viteIndexHtmlMiddleware(req, res) {
    res.end("index html");
  });
  server.middlewares.use(function vite404Middleware(req, res) {
    res.end("vite 404");
  });
  postHook();
  return server;
}

// Runs the middleware stack like connect does, then answers 404 "fell through"
// so tests can tell when the plugin passed a request on.
function listen(server) {
  const app = http.createServer((req, res) => {
    const layers = server.middlewares.stack.slice();
    function next(error) {
      if (error) {
        res.statusCode = 500;
        res.end(String(error));
        return;
      }
      const layer = layers.shift();
      if (!layer) {
        res.statusCode = 404;
        res.end("fell through");
        return;
      }
      layer.handle(req, res, next);
    }
    next();
  });
  return new Promise((done) => app.listen(0, "127.0.0.1", () => done(app)));
}

function get(app, path) {
  const { port } = app.address();
  return new Promise((done, fail) => {
    http.get({ host: "127.0.0.1", port, path }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => body += chunk);
      res.on("end", () => done({ status: res.statusCode, headers: res.headers, body }));
    }).on("error", fail);
  });
}

describe("noFallback()", () => {
  it("only works in middleware mode", () => {
    assert.throws(
      () => noFallback().configureServer(fakeViteServer({ middlewareMode: false })),
      MIDDLEWARE_MODE_ERROR,
    );
  });
  
  it("blocks Vite's fallback middlewares and keeps the others", () => {
    const server = setUpPlugin();
    const names = server.middlewares.stack.map((layer) => layer.handle.name);
    assert.deepEqual(names, [
      "viteServeStaticMiddleware",
      "customViteHtmlTransformMiddleware",
    ]);
  });
  
  describe("serving HTML", () => {
    let app;
    
    before(async () => {
      app = await listen(setUpPlugin({ headers: { "X-Test": "yes" } }));
    });
    
    after(() => {
      app.close();
    });
    
    it("serves a folder's index.html, transformed by Vite, with the configured headers", async () => {
      const res = await get(app, "/");
      assert.equal(res.status, 200);
      assert.match(res.headers["content-type"], HTML_CONTENT_TYPE);
      assert.equal(res.headers["x-test"], "yes");
      assert.match(res.body, HOME_PAGE_BODY);
      assert.match(res.body, TRANSFORMED_ROOT);
    });
    
    it("serves a nested folder's index.html, with or without a trailing slash", async () => {
      for (const path of ["/about/", "/about"]) {
        const res = await get(app, path);
        assert.equal(res.status, 200, path);
        assert.match(res.body, ABOUT_PAGE_BODY);
      }
    });
    
    it("ignores the query string when finding index.html", async () => {
      const res = await get(app, "/about/?tab=team");
      assert.equal(res.status, 200);
      assert.match(res.body, ABOUT_PAGE_BODY);
      assert.match(res.body, TRANSFORMED_ABOUT_WITH_QUERY);
    });
    
    it("passes requests with no index.html on to the next middleware", async () => {
      for (const path of ["/missing", "/missing/", "/about/missing.js"]) {
        const res = await get(app, path);
        assert.equal(res.status, 404, path);
        assert.equal(res.body, "fell through");
      }
    });
  });
  
  it("works when no server headers are configured", async () => {
    const app = await listen(setUpPlugin());
    try {
      const res = await get(app, "/");
      assert.equal(res.status, 200);
      assert.match(res.body, HOME_PAGE_BODY);
    } finally {
      app.close();
    }
  });
});
