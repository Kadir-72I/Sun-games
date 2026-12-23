# Sun Games — v1.4

Koyu ve altın temalı, Windows/Linux uyumlu masaüstü odaklı web oyun portalı.

## Gereksinimler ve hızlı başlatma
Node.js (npm) veya Bun gerekir. `baslat-windows.bat` ya da `baslat-linux.sh` geliştirme modunu başlatır. Manuel olarak:

```sh
npm install
npm run dev
# veya
bun install
bun run dev
```

Vite geliştirme sunucusu `npm run dev` ile çalışır (varsayılan port 5173; `npm run dev -- --port 5180` ile değiştirilebilir). Geliştirme sunucusu kod değişikliklerini anında yansıtır. Paket sürümü için `npm run build` ile `dist` üretin, sonra `node dist/standalone.js` kullanın; paket sunucusu `server/standalone.ts` kaynak kodundan derlenerek/dağıtım paketine dahil edilerek çalıştırılmalıdır. Paket sunucusu `PORT` (varsayılan 5173) ve `SUN_DIST_DIR` ortam değişkenlerini destekler. Geliştirme ve paket sunucuları yerel makine yanında ağ arayüzlerinde de erişime açılabilir; LAN adresi aynı ağdaki cihazlarla kullanılabilir.

## Oyunlar

- **Buckshot: Ölüm Masası** — tek oyunculu yapay zekâ düellosu ve 1v1 LAN.
- **Sun Brawl** — arena aksiyonu, yerel/LAN çok oyunculu odalar.
- **Imperium: Çağların Tarihi** — büyük strateji, 2–8 oyunculu oda tabanlı çok oyunculu.
- **Solaris: Tutulma** — aksiyon roguelite, 2–4 oyunculu co-op ve arena PvP.

Dört oyunun çok oyunculu özellikleri aynı LAN/erişilebilir sunucu üzerindeki WebSocket bağlantılarına dayanır; bu projede genel internet üzerinden merkezi eşleştirme veya barındırılan hesap hizmeti yoktur. Güvenlik duvarı ve ağ yönlendirme kuralları bağlantıyı etkileyebilir. `npm run dev` Vite geliştirme akışını kullanır; paket sunucusu statik `dist` dosyalarını ve oyun WebSocket uçlarını sunar.

## Kontroller
Oyun içi kontroller oyunun üst çubuğunda ve ilgili ekranlarında gösterilir. Portal filtreleri arama ve tür seçimini destekler; kartlar klavye ile açılabilir.
