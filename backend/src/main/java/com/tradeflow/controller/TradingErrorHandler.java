package com.tradeflow.controller;

import com.tradeflow.analytics.PortfolioAnalyticsController;
import com.tradeflow.analytics.ResearchController;
import com.tradeflow.orders.ConditionalOrderController;
import com.tradeflow.orders.OrderController;
import com.tradeflow.service.TradeRejectedException;
import com.tradeflow.watchlist.WatchlistController;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.TransientDataAccessException;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.jdbc.CannotGetJdbcConnectionException;
import org.springframework.transaction.CannotCreateTransactionException;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.resource.NoResourceFoundException;
import org.springframework.web.util.DisconnectedClientHelper;

import java.util.LinkedHashMap;
import java.util.Map;

@RestControllerAdvice(assignableTypes = {
        TradingController.class,
        ConditionalOrderController.class,
        OrderController.class,
        PortfolioAnalyticsController.class,
        ResearchController.class,
        WatchlistController.class,
        PriceHistoryController.class,
        MarketController.class,
        StatusController.class
})
public class TradingErrorHandler {
    private static final Logger LOG = LoggerFactory.getLogger(TradingErrorHandler.class);

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<Map<String, String>> invalidInput() {
        return error(HttpStatus.BAD_REQUEST, "Invalid request fields");
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<Map<String, String>> unreadableBody() {
        return error(HttpStatus.BAD_REQUEST, "Invalid request payload");
    }

    @ExceptionHandler({MethodArgumentTypeMismatchException.class, MissingServletRequestParameterException.class})
    public ResponseEntity<Map<String, String>> badParameter() {
        return error(HttpStatus.BAD_REQUEST, "Invalid request parameter");
    }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    public ResponseEntity<Map<String, String>> methodNotAllowed() {
        return error(HttpStatus.METHOD_NOT_ALLOWED, "Method not allowed");
    }

    @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
    public ResponseEntity<Map<String, String>> unsupportedMediaType() {
        return error(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "Unsupported content type");
    }

    @ExceptionHandler(NoResourceFoundException.class)
    public ResponseEntity<Map<String, String>> notFound() {
        return error(HttpStatus.NOT_FOUND, "Resource not found");
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<Map<String, String>> conflict() {
        return error(HttpStatus.CONFLICT, "Request conflicts with existing data");
    }

    @ExceptionHandler(TradeRejectedException.class)
    public ResponseEntity<Map<String, String>> rejected(TradeRejectedException ex) {
        Map<String, String> body = new LinkedHashMap<>();
        body.put("message", ex.getCode().message());
        body.put("code", ex.getCode().name());
        if (ex.getDetail() != null) {
            body.put("detail", ex.getDetail());
        }
        return ResponseEntity.status(ex.getStatusCode()).cacheControl(CacheControl.noStore()).body(body);
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String, String>> status(ResponseStatusException ex) {
        return error(ex.getStatusCode(), ex.getReason() == null ? "Request failed" : ex.getReason());
    }

    @ExceptionHandler({
            CannotGetJdbcConnectionException.class,
            CannotCreateTransactionException.class,
            DataAccessResourceFailureException.class,
            TransientDataAccessException.class
    })
    public ResponseEntity<Map<String, String>> serviceUnavailable(Exception ex) {
        LOG.warn("API request hit temporary data access failure: {}", ex.getClass().getSimpleName());
        return error(HttpStatus.SERVICE_UNAVAILABLE, "Service temporarily unavailable");
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<Map<String, String>> unexpected(Exception ex) {
        // The browser left before the answer was written. Nobody is waiting, and nothing went wrong here.
        if (DisconnectedClientHelper.isClientDisconnectedException(ex)) {
            return null;
        }
        if (DatabaseOutage.causedBy(ex)) {
            return serviceUnavailable(ex);
        }
        LOG.error("Unhandled API error: {}", ex.getClass().getSimpleName());
        return error(HttpStatus.INTERNAL_SERVER_ERROR, "Internal server error");
    }

    private ResponseEntity<Map<String, String>> error(HttpStatusCode status, String message) {
        return ResponseEntity.status(status).cacheControl(CacheControl.noStore()).body(Map.of("message", message));
    }
}
