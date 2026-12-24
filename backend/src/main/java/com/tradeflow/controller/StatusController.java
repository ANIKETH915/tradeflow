package com.tradeflow.controller;

import com.tradeflow.config.DatabaseProbe;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api/v1")
public class StatusController {
    private final DatabaseProbe database;

    public StatusController(DatabaseProbe database) {
        this.database = database;
    }

    @GetMapping("/status")
    public ResponseEntity<Map<String, String>> getStatus() {
        boolean ready = database.isReady();
        return ResponseEntity.status(ready ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE)
                .cacheControl(CacheControl.noStore())
                .body(Map.of(
                        "application", "TradeFlow",
                        "status", ready ? "UP" : "DOWN",
                        "mode", "PAPER_TRADING",
                        "apiVersion", "v1"
                ));
    }
}
