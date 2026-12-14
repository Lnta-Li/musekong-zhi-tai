// One-off static server for the sendImage fallback test.
const js = Buffer.from(process.env.SEND_IMAGE_JS_B64 ?? "", "base64").toString();
const html = await Bun.file("tests/send-image-fallback.html").text();
Bun.serve({
  port: 4299,
  hostname: "127.0.0.1",
  fetch(req) {
    const u = new URL(req.url);
    if (u.pathname === "/")
      return new Response(html, { headers: { "content-type": "text/html" } });
    if (u.pathname === "/sendImage.js")
      return new Response(
        "window.__module = { exports: {} };\n(function(module, exports){\n" +
          js +
          "\n})(window.__module, window.__module.exports);",
        { headers: { "content-type": "text/javascript" } },
      );
    return new Response("missing", { status: 404 });
  },
});
