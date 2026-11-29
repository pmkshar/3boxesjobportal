#!/usr/bin/env python3
"""Minimal local SMTP catcher for end-to-end tests (raw asyncio, no STARTTLS).

Greets with a plain EHLO (no STARTTLS capability advertised), accepts any
MAIL/RCPT/DATA and writes each email to /tmp/mailcatcher/<n>.eml. Used to
verify the welcome-email pipeline without touching real inboxes.
"""
import asyncio
import os

OUT_DIR = '/tmp/mailcatcher'
os.makedirs(OUT_DIR, exist_ok=True)

count = 0


async def handle(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
    global count
    mail_from, rcpt = '', ''
    print('session opened', flush=True)

    def send(line: str) -> None:
        writer.write((line + '\r\n').encode())

    send('220 local-catcher ESMTP')
    await writer.drain()
    while True:
        try:
            raw = await reader.readline()
        except (ConnectionError, asyncio.IncompleteReadError):
            break
        if not raw:
            break
        line = raw.decode('utf-8', errors='replace').strip()
        upper = line.upper()
        if upper.startswith('EHLO'):
            send('250-local-catcher')
            send('250-8BITMIME')
            send('250 SIZE 10485760')
        elif upper.startswith('HELO'):
            send('250 local-catcher')
        elif upper.startswith('MAIL FROM'):
            mail_from = line
            send('250 OK')
        elif upper.startswith('RCPT TO'):
            rcpt = (rcpt + ' ' + line).strip()
            send('250 OK')
        elif upper == 'DATA':
            send('354 End data with <CR><LF>.<CR><LF>')
            await writer.drain()
            body_lines = []
            while True:
                data = await reader.readline()
                if not data:
                    break
                text = data.decode('utf-8', errors='replace')
                if text.rstrip('\r\n') == '.':
                    break
                body_lines.append(text)
            count += 1
            os.makedirs(OUT_DIR, exist_ok=True)  # the dir may be cleaned between runs
            path = os.path.join(OUT_DIR, f'{count:02d}.eml')
            with open(path, 'w', encoding='utf-8') as f:
                f.write(mail_from + '\n')
                f.write(rcpt + '\n')
                f.writelines(body_lines)
            print(f'stored {path}', flush=True)
            send('250 OK: queued')
        elif upper == 'QUIT':
            send('221 Bye')
            await writer.drain()
            break
        elif upper == 'RSET':
            mail_from, rcpt = '', ''
            send('250 OK')
        else:
            send('250 OK')
        await writer.drain()
    try:
        writer.close()
    except ConnectionError:
        pass


async def main() -> None:
    server = await asyncio.start_server(handle, '127.0.0.1', 2525)
    print('SMTP catcher listening on 127.0.0.1:2525 (plain, no STARTTLS)', flush=True)
    async with server:
        await server.serve_forever()


if __name__ == '__main__':
    asyncio.run(main())
