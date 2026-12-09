package splitbro.server;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;

/**
 * Serves HTML, CSS, and vanilla JS assets from the web/ directory safely.
 */
public final class StaticHandler implements HttpHandler {
    private static final Map<String, String> MIME = Map.of(
            ".html", "text/html; charset=utf-8",
            ".css", "text/css; charset=utf-8",
            ".js", "application/javascript; charset=utf-8",
            ".json", "application/json; charset=utf-8",
            ".svg", "image/svg+xml",
            ".png", "image/png",
            ".ico", "image/x-icon"
    );

    private final Path webRoot;

    public StaticHandler(Path webRoot) {
        this.webRoot = webRoot.toAbsolutePath().normalize();
    }

    private static final java.util.Set<String> ALLOWED_FILES = java.util.Set.of(
            "index.html", "styles.css", "app.js", "engine.js", "i18n.js", "charts.js", "receipt.js"
    );

    @Override
    public void handle(HttpExchange ex) throws IOException {
        String path = ex.getRequestURI().getPath();
        if (path == null || path.equals("/") || path.isEmpty()) {
            path = "/index.html";
        }
        String rel = path.startsWith("/") ? path.substring(1) : path;
        if (!ALLOWED_FILES.contains(rel)) {
            rel = "index.html";
        }
        Path target = webRoot.resolve(rel).normalize();
        if (!target.startsWith(webRoot) || Files.isDirectory(target) || !Files.exists(target)) {
            target = webRoot.resolve("index.html");
        }
        if (!Files.exists(target)) {
            byte[] nf = "Not Found".getBytes();
            ex.sendResponseHeaders(404, nf.length);
            try (OutputStream os = ex.getResponseBody()) {
                os.write(nf);
            }
            return;
        }
        String fileName = target.getFileName().toString().toLowerCase();
        String contentType = "application/octet-stream";
        for (var e : MIME.entrySet()) {
            if (fileName.endsWith(e.getKey())) {
                contentType = e.getValue();
                break;
            }
        }
        byte[] bytes = Files.readAllBytes(target);
        ex.getResponseHeaders().set("Content-Type", contentType);
        ex.getResponseHeaders().set("Cache-Control", "no-store");
        ex.sendResponseHeaders(200, bytes.length);
        try (OutputStream os = ex.getResponseBody()) {
            os.write(bytes);
        }
    }
}
