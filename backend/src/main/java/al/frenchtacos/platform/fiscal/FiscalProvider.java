package al.frenchtacos.platform.fiscal;

import al.frenchtacos.platform.fiscal.Fiscal.Document;

/** Lidhja me administratën tatimore përmes një ofruesi të certifikuar. Për punë reale shtohet një implementim i ri këtu. */
public interface FiscalProvider {
    boolean test();

    /** NSLF: kodi që llogarit lëshuesi nga fushat e dokumentit. */
    String nslf(String nipt, java.time.Instant issuedAt, String series, int ordinal, int total);

    /** Regjistron dokumentin dhe kthen NIVF. Hedh gabim kur dërgimi dështon; dokumenti provohet përsëri. */
    String register(Document document);
}
