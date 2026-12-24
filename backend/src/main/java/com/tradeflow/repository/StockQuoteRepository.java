package com.tradeflow.repository;

import com.tradeflow.entity.StockQuote;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface StockQuoteRepository extends JpaRepository<StockQuote, String> {
    List<StockQuote> findAllByOrderBySymbolAsc();

    /** A shared lock: trades on one symbol run together, but the price cannot move until they commit. */
    @Lock(LockModeType.PESSIMISTIC_READ)
    @Query("select q from StockQuote q where q.symbol = :symbol")
    Optional<StockQuote> findExecutable(@Param("symbol") String symbol);
}
