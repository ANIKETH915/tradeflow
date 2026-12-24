package com.tradeflow.market;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.ActiveProfiles;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.net.http.WebSocketHandshakeException;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;

@ActiveProfiles("test")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "spring.datasource.url=jdbc:h2:mem:tradeflow_stream;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
        "tradeflow.simulation.enabled=false"
})
class MarketStreamTest {

    @LocalServerPort
    private int port;

    @Autowired
    private MarketStreamHandler stream;

    @Test
    void publicSocketReceivesOnlyMarketInvalidations() throws Exception {
        BlockingQueue<String> messages = new LinkedBlockingQueue<>();
        CompletableFuture<Integer> closed = new CompletableFuture<>();
        WebSocket socket = connect("http://localhost:5173", new WebSocket.Listener() {
            @Override
            public void onOpen(WebSocket webSocket) {
                webSocket.request(1);
            }

            @Override
            public java.util.concurrent.CompletionStage<?> onText(
                    WebSocket webSocket, CharSequence data, boolean last
            ) {
                messages.add(data.toString());
                webSocket.request(1);
                return CompletableFuture.completedFuture(null);
            }

            @Override
            public java.util.concurrent.CompletionStage<?> onClose(
                    WebSocket webSocket, int statusCode, String reason
            ) {
                closed.complete(statusCode);
                return CompletableFuture.completedFuture(null);
            }
        }).get(10, TimeUnit.SECONDS);

        try {
            assertEquals("{\"type\":\"READY\"}", messages.poll(5, TimeUnit.SECONDS));
            stream.publishUpdate();
            assertEquals("{\"type\":\"MARKET_UPDATED\"}", messages.poll(5, TimeUnit.SECONDS));
            socket.sendText("BUY", true).get(5, TimeUnit.SECONDS);
            assertEquals(1008, closed.get(5, TimeUnit.SECONDS));
        } finally {
            socket.abort();
        }
    }

    @Test
    void rejectsUnapprovedBrowserOrigin() {
        var failure = assertThrows(ExecutionException.class, () ->
                connect("https://unapproved.example", new WebSocket.Listener() {})
                        .get(10, TimeUnit.SECONDS));
        assertInstanceOf(WebSocketHandshakeException.class, failure.getCause());
        assertEquals(403, ((WebSocketHandshakeException) failure.getCause())
                .getResponse().statusCode());
    }

    @Test
    void enforcesPerIpLimitAndReleasesClosedSlots() throws Exception {
        List<WebSocket> sockets = new java.util.ArrayList<>();
        try {
            for (int i = 0; i < MarketStreamHandler.MAX_SESSIONS_PER_IP; i++) {
                WebSocket socket = connect("http://localhost:5173", new WebSocket.Listener() {})
                        .get(10, TimeUnit.SECONDS);
                sockets.add(socket);
            }
            var extraClose = new CompletableFuture<Integer>();
            WebSocket extra = connect("http://localhost:5173", new WebSocket.Listener() {
                @Override
                public java.util.concurrent.CompletionStage<?> onClose(
                        WebSocket webSocket, int statusCode, String reason) {
                    extraClose.complete(statusCode);
                    return CompletableFuture.completedFuture(null);
                }
            }).get(10, TimeUnit.SECONDS);
            assertEquals(1008, extraClose.get(5, TimeUnit.SECONDS));
            extra.abort();

            sockets.remove(0).sendClose(WebSocket.NORMAL_CLOSURE, "done").get(5, TimeUnit.SECONDS);
            long deadline = System.currentTimeMillis() + 5000;
            while (stream.activeSessionCount() >= MarketStreamHandler.MAX_SESSIONS_PER_IP
                    && System.currentTimeMillis() < deadline) {
                Thread.sleep(50);
            }
            WebSocket replacement = connect("http://localhost:5173", new WebSocket.Listener() {})
                    .get(10, TimeUnit.SECONDS);
            sockets.add(replacement);
        } finally {
            for (WebSocket s : sockets) {
                s.abort();
            }
        }
    }

    private CompletableFuture<WebSocket> connect(String origin, WebSocket.Listener listener) {
        return HttpClient.newHttpClient().newWebSocketBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .header("Origin", origin)
                .buildAsync(URI.create("ws://localhost:" + port + "/api/v1/market/stream"), listener);
    }
}
