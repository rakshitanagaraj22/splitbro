package splitbro;

import com.sun.net.httpserver.HttpServer;
import splitbro.server.ApiHandler;
import splitbro.server.StaticHandler;
import splitbro.store.DataStore;

import java.net.InetSocketAddress;
import java.nio.file.Path;
import java.util.concurrent.Executors;

/**
 * Entry point for SplitBro — pure Java 21 web server hosting the HTML/CSS/JS app & REST API.
 */
public final class Main {
    public static void main(String[] args) throws Exception {
        int port = 8080;
        if (args.length > 0) {
            try { port = Integer.parseInt(args[0]); } catch (NumberFormatException ignored) {}
        } else if (System.getenv("PORT") != null) {
            try { port = Integer.parseInt(System.getenv("PORT")); } catch (NumberFormatException ignored) {}
        }

        Path baseDir = Path.of("").toAbsolutePath().normalize();
        Path dbPath = baseDir.resolve("data").resolve("splitbro-db.json");
        Path webPath = baseDir;

        DataStore store = new DataStore(dbPath);
        HttpServer server = HttpServer.create(new InetSocketAddress(port), 0);
        server.createContext("/api/", new ApiHandler(store));
        server.createContext("/", new StaticHandler(webPath));
        server.setExecutor(Executors.newVirtualThreadPerTaskExecutor());

        Runtime.getRuntime().addShutdownHook(new Thread(() -> server.stop(0)));
        server.start();
        System.out.println("SplitBro Java Server running at http://127.0.0.1:" + port + "/");
    }
}
