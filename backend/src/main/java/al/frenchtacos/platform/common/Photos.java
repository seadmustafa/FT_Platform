package al.frenchtacos.platform.common;

public final class Photos {
    private Photos() {}

    public record Photo(String type, byte[] data) {
        /** Lloji lexohet nga vetë përmbajtja, jo nga ajo që thotë pajisja. */
        public static Photo of(byte[] d) {
            String type = d.length <= 12 ? null
                : (d[0] & 0xff) == 0xff && (d[1] & 0xff) == 0xd8 ? "image/jpeg"
                : (d[0] & 0xff) == 0x89 && d[1] == 'P' && d[2] == 'N' && d[3] == 'G' ? "image/png"
                : d[0] == 'R' && d[1] == 'I' && d[2] == 'F' && d[3] == 'F' && d[8] == 'W' && d[9] == 'E' && d[10] == 'B' && d[11] == 'P' ? "image/webp" : null;
            if (type == null) throw ApiException.bad("invalid_photo");
            return new Photo(type, d);
        }
    }
}
