# Çok oyunculu protokolü

Sunucu WebSocket yolları: `/ws/solaris`, `/ws/imperium`, `/ws/brawl`, `/ws/buckshot`.
İstemci mesajları UTF-8 JSON nesnesidir ve `type` alanı zorunludur. Sunucu 64 KiB üzerindeki,
JSON olmayan veya bilinmeyen türdeki mesajları `{type:"error",error:{code,message}}` ile reddeder.

## LAN keşfi ve odalar

- `list_rooms`: oda listesi ister.
- `create_room`: oyunun seçenekleriyle oda açar (`name`, Solaris/Brawl `mode`, Buckshot `roundsMode`).
- `join_room`: `code` ile katılır. Kod dört karakterlik, karışıklık yaratan harfleri içermeyen koddur.
- `leave_room`: odadan ayrılır.
- Sunucu `welcome`, `rooms_list`, `room_state`, `redirect_host` ve gerektiğinde standart `error` yanıtı verir.

## Oyun mesajları

- Genel: `ping` (`t`), `update_member`, `update_settings`, `start_match`, `return_lobby`.
- Solaris ve Brawl istemci girdisi `client_input` (`input`), host anlık görüntüsü `host_state` (`snap`).
- Buckshot oyuncu eylemi `client_action` (`action`), host görünümü `host_view` (`view`).
- Imperium eylemleri `imperium_action` ve `chat` oyun protokolündeki alanları taşır.

İleti gövdesi 64 KiB, aktarılan aksiyon/görünüm nesnesi 16 KiB ile sınırlıdır. İstemci kimliği
ve oda rolü sunucu bağlantısından belirlenir; host gerektiren ayarlar ve maç başlangıcı yalnızca
host tarafından kabul edilir. Oyun motoru kendi eylem semantiğini doğrulamalıdır; bu ağ katmanı
boyut, JSON biçimi, mesaj türü ve rol sınırını uygular.
