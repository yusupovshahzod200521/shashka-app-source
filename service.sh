#!/data/data/com.termux/files/usr/bin/bash
# Shashka xizmatini boshqarish: start | stop | restart | status | url | logs
# `4` buyrug'i shu skriptni chaqiradi. Boshqa loyihalarga tegmaydi.
set -u

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RUNTIME="$DIR/.runtime"
LOGS="$DIR/logs"
mkdir -p "$RUNTIME" "$LOGS"

PY="${PREFIX:-/data/data/com.termux/files/usr}/bin/python3"
if [ ! -x "$PY" ]; then
  PY="$(command -v python3 2>/dev/null || true)"
fi
if [ -z "$PY" ]; then
  echo "python3 topilmadi. Termux'da: pkg install python"
  exit 1
fi

cmd="${1:-start}"

case "$cmd" in
  start)
    # Bir vaqtda ikki marta ishga tushirishdan himoya (start.lock faqat shu skriptga tegishli).
    exec 9>"$RUNTIME/start.lock"
    if ! flock -w 15 9; then
      echo "Boshqa ishga tushirish jarayoni davom etmoqda. Birozdan keyin '4 status' ni tekshiring."
      exit 1
    fi

    if "$PY" "$DIR/service.py" status >/dev/null 2>&1; then
      echo "Shashka xizmati allaqachon ishlayapti."
      "$PY" "$DIR/service.py" status
      exit 0
    fi

    # Log juda kattalashsa, oddiy rotatsiya (faqat loyiha ichidagi loglar).
    if [ -f "$LOGS/service.log" ]; then
      size="$(wc -c < "$LOGS/service.log" 2>/dev/null || echo 0)"
      if [ "${size:-0}" -gt 2000000 ] 2>/dev/null; then
        mv -f "$LOGS/service.log" "$LOGS/service.log.1" 2>/dev/null || true
      fi
    fi

    # 9>&- — start.lock fayl deskriptori bola jarayonga meros bo'lmaydi.
    (
      cd "$DIR" || exit 1
      exec setsid nohup "$PY" -u "$DIR/service.py" run >>"$LOGS/service.log" 2>&1 </dev/null
    ) 9>&- &

    ok=0
    for _ in $(seq 1 60); do
      if "$PY" "$DIR/service.py" status >/dev/null 2>&1; then
        ok=1
        break
      fi
      sleep 0.2
    done

    if [ "$ok" -eq 1 ]; then
      "$PY" "$DIR/service.py" status
      echo ""
      echo "To‘xtatish: 4 stop · Qayta ishga tushirish: 4 restart · Loglar: 4 logs"
      exit 0
    else
      echo "Shashka xizmati ishga tushmadi. Oxirgi loglar:"
      tail -n 25 "$LOGS/service.log" 2>/dev/null || true
      exit 1
    fi
    ;;
  stop)
    "$PY" "$DIR/service.py" stop
    ;;
  restart)
    "$PY" "$DIR/service.py" stop >/dev/null 2>&1 || true
    sleep 0.4
    exec "$DIR/service.sh" start
    ;;
  status)
    "$PY" "$DIR/service.py" status
    ;;
  url)
    "$PY" "$DIR/service.py" url
    ;;
  logs)
    tail -n 80 -f "$LOGS/service.log"
    ;;
  *)
    echo "Foydalanish: 4 [start|stop|restart|status|url|logs]"
    exit 2
    ;;
esac
