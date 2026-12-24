package com.tradeflow.repository;

import com.tradeflow.entity.PaperTrade;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.math.BigDecimal;
import java.util.UUID;
import java.util.Optional;

public interface PaperTradeRepository extends JpaRepository<PaperTrade, UUID>,
        JpaSpecificationExecutor<PaperTrade> {
    Optional<PaperTrade> findByTraderIdAndRequestKey(UUID traderId, UUID requestKey);

    Page<PaperTrade> findAllByTraderId(UUID traderId, Pageable pageable);

    @Query("select sum(t.realizedPnl) from PaperTrade t where t.traderId = :id")
    BigDecimal sumRealizedPnl(@Param("id") UUID id);
}
