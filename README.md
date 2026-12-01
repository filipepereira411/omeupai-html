[README.md](https://github.com/user-attachments/files/35577957/README.md)
# omeupai.com/filipe
Outro site: https://omeupaigest.vercel.app/

Site simples em HTML, CSS e JavaScript puro, servido por um servidor Node **sem dependências**.
A pasta do projeto é `C:\Users\JCPereira\Desktop\Filipe Pereira\omeupai.com\filipe`.
O acesso é identificado pelo IP da máquina na rede local:

| Perfil | IP | O que pode fazer |
| --- | --- | --- |
| `admin_pai` | `192.168.1.88` | Ver tudo, adicionar e remover administradores e clientes |
| `admin` | IP registado no ficheiro | Ver a lista de utilizadores e a área de clientes |
| `cliente` | IP registado no ficheiro | Ver apenas os seus dados |
| `visitante` | qualquer outro IP | Ver só a página pública |

## Arrancar

```powershell
cd "C:\Users\JCPereira\Desktop\Filipe Pereira\omeupai.com\filipe"
node server.js
```

Abrir:

- `http://192.168.1.88:3000/omeupai.com/filipe/` — página pública
- `http://192.168.1.88:3000/omeupai.com/filipe/cliente` — área de clientes
- `http://192.168.1.88:3000/omeupai.com/filipe/admin` — administração (só admin_pai e admins)

Porta alternativa:

```powershell
$env:PORT=8080
node server.js
```

Para arrancar com recarregamento automático: `npm run dev`.

## Estrutura

```text
omeupai.com/filipe/
├── server.js              # servidor HTTP + API + controlo de acesso
├── package.json
├── data/
│   └── acesso.json        # IP do admin_pai, nome e lista de utilizadores
├── index.html             # página pública
├── cliente.html           # área de clientes
├── admin.html             # painel de gestão
├── css/estilo.css
└── js/app.js
```

## Registar utilizadores

O ficheiro `C:\Users\JCPereira\Desktop\Filipe Pereira\omeupai.com\filipe\data\acesso.json` é criado automaticamente com o admin_pai:

```json
{
  "adminPaiIp": "192.168.1.88",
  "adminPaiNome": "Filipe",
  "utilizadores": [
    { "nome": "Maria", "ip": "192.168.1.20", "perfil": "cliente", "nota": "Cliente desde 2026" },
    { "nome": "João", "ip": "192.168.1.21", "perfil": "admin", "nota": "" }
  ]
}
```

Também é possível adicionar e remover utilizadores no painel `/omeupai.com/filipe/admin` quando se acede a partir do IP `192.168.1.88`.

## API

| Método | Caminho | Permissão | Descrição |
| --- | --- | --- | --- |
| GET | `/api/sessao` | todos | Devolve perfil, nome, IP e permissões do IP atual |
| GET | `/api/utilizadores` | admin_pai, admin | Lista utilizadores e IP do admin_pai |
| POST | `/api/utilizadores` | admin_pai | Adiciona `{ nome, ip, perfil, nota }` |
| POST | `/api/utilizadores/remover` | admin_pai | Remove `{ ip }` |

## Segurança

- O perfil vem de `req.socket.remoteAddress`; cabeçalhos como `X-Forwarded-For` são ignorados.
- Só são servidos os ficheiros da lista branca em `server.js`. `data/`, `server.js`, `package.json` e `README.md` não são acessíveis por HTTP.
- CSP bloqueia scripts inline, `onclick=` e assets externos; todo o JavaScript está em `js/app.js`.
- Os dados são inseridos no DOM com `textContent`, nunca com HTML direto.
- **A autenticação por IP serve apenas para a rede local.** Qualquer pessoa com acesso físico ou à mesma máquina herda o perfil. Para publicar em `omeupai.com` é preciso DNS, HTTPS/inverso proxy e substituir a identificação por IP por login com palavra-passe.
