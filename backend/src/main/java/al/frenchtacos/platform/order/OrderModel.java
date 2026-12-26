package al.frenchtacos.platform.order;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class OrderModel {
    private OrderModel() {}

    public enum Channel { COUNTER, PHONE, APP, WHATSAPP, WOLT }
    public enum Fulfilment { PICKUP, DELIVERY, DINE_IN }
    public enum Status { PENDING, PREPARING, READY, OUT_FOR_DELIVERY, COMPLETED, REJECTED, CANCELLED }
    public enum Payment { CASH, CARD_TERMINAL, MIXED, BANK }
    public enum CancelReason { CUSTOMER_LEFT, WRONG_ORDER, OUT_OF_STOCK, KITCHEN_DELAY, PAYMENT_FAILED, NOT_DELIVERED, OTHER }
    public enum FoodFate { DISCARDED, NOT_COOKED, GIVEN_AWAY }

    public record Address(@NotBlank @Size(max = 160) String street, @Size(max = 20) String entrance, @Size(max = 20) String floor, @Size(max = 20) String apartment,
                          @Size(max = 200) String landmark, Double lat, Double lng) {}
    public record LineInput(long productId, @Min(1) @Max(50) int quantity, @NotNull List<Long> optionIds, @Size(max = 200) String note) {}
    public record OrderInput(UUID id, long branchId, @NotNull Channel channel, @NotNull Fulfilment fulfilment, @NotEmpty @Size(max = 40) List<@Valid LineInput> lines,
                             @Size(max = 80) String customerName, @Size(max = 20) String customerPhone, @Valid Address address, @Size(max = 300) String note,
                             Payment paymentMethod, @Min(0) Integer cashTendered, Instant scheduledFor, Long couponId) {}

    /** Rresht që arka e ka shitur tashmë, me çmimin që pagoi klienti. */
    public record SoldLine(long productId, @Min(1) @Max(50) int quantity, @Min(0) int unitPrice, @NotNull List<Long> optionIds, @Size(max = 200) String note) {}

    /** Zgjedhja siç ishte në çastin e porosisë. Ndryshimet e mëvonshme të menusë nuk e prekin. */
    public record ChosenOption(long id, String group, String kind, Map<String, String> name, int price) {}
    public record PricedLine(long productId, Map<String, String> name, int quantity, int unitPrice, double vatRate, List<ChosenOption> options, String note) {
        public int total() {
            return unitPrice * quantity;
        }
    }

    public record Person(Long id, String name) {}
    public record Event(String from, String to, String by, Instant at, Object detail) {}
    public record Cancellation(String documentNo, CancelReason reason, String note, FoodFate foodFate, int refund, String requestedBy, String approvedBy, Instant at) {}
    public record Order(UUID id, long branchId, int number, LocalDate businessDay, Channel channel, Fulfilment fulfilment, Status status,
                        String customerName, String customerPhone, Address address, String note, int subtotal, int discount, int deliveryFee, int total,
                        Payment paymentMethod, Integer cashTendered, Instant promisedAt, String rejectReason, String createdBy,
                        Instant createdAt, Instant scheduledFor, Long customerId, Instant acceptedAt, Instant readyAt, Instant completedAt,
                        Instant paidAt, Instant calledAt, boolean offline, List<PricedLine> lines, Cancellation cancellation) {}
}
