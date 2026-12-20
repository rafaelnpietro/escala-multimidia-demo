# Escala da Multimídia · demo

> Versão de demonstração de um sistema real que organiza a equipe de som, transmissão e projeção dos cultos de uma igreja. Igreja, pessoas, e-mails e músicas desta demo são **fictícios**.

**▶ Demo ao vivo: [escala-multimidia-demo.vercel.app](https://escala-multimidia-demo.vercel.app)** · entre com um clique como **administração** ou como **voluntária** na faixa amarela do topo.

![Página inicial da demo](docs/home.png)

## O problema

A escala da equipe de multimídia era montada à mão, em planilha e mensagens de WhatsApp. Toda semana alguém precisava descobrir quem podia servir, equilibrar quem já tinha servido muito, avisar mudanças de última hora e mandar o repertório e os avisos do culto.

## O que o sistema faz

- **Gera a escala sozinho** para o ano inteiro, respeitando as áreas de cada pessoa e os domingos em que ela não pode, e equilibrando frequência, repetição e espaçamento.
- **Voluntários se cadastram**, marcam a indisponibilidade e veem a própria escala. A administração aprova novos cadastros.
- **Toda mudança vira uma proposta** com o antes e depois, e só vale depois de aprovada. Quem foi afetado recebe e-mail.
- **Lembrete semanal** na sexta, que trava a escala do domingo. Ajustes de última hora continuam possíveis, passando por aprovação.
- **Áreas configuráveis** (Som, Transmissão, Iluminação…) com número de vagas por domingo.
- **Conteúdo do culto:** avisos com anexos e repertório, com biblioteca de músicas importada do Holyrics.
- **Compartilhar:** copiar texto para o WhatsApp, baixar imagem ou imprimir em PDF.

| Escala geral | Painel da administração |
| --- | --- |
| ![Escala geral](docs/escala.png) | ![Painel](docs/admin.png) |
| **Conteúdo do culto** | **No celular** |
| ![Conteúdo do culto](docs/conteudo.png) | <img src="docs/celular.png" alt="Versão para celular" width="260"> |

## Feito com IA, com revisão humana

Construí este sistema conduzindo agentes de IA, definindo o problema, testando cada versão com a equipe e decidindo o que ia para produção.

- **[Codex](https://openai.com/codex/)** construiu a base: o app, o gerador de escala, o fluxo de aprovação, os e-mails e o conteúdo do culto.
- **[Claude Code](https://claude.com/claude-code)** revisou o código, tornou as áreas configuráveis, redesenhou o visual, permitiu trocas em culto já travado e preparou esta versão demo sem dados reais.

Cada mudança passou por testes automatizados, por uma homologação local com banco separado e só então foi publicada.

## Stack

Next.js 16 (App Router, Server Actions) · React 19 · TypeScript · Prisma + PostgreSQL (Neon) · Vercel (deploy e cron) · Zod · Vitest · Resend / Gmail para e-mail.

Alguns cuidados do código: transações com advisory lock para não haver duas escalas gerando ao mesmo tempo, tokens de sessão guardados só como hash, rate limit no login, validação de anexos pelo conteúdo do arquivo e exclusão de conta que anonimiza o histórico.

## O que muda na demo

A variável `DEMO_MODE=true` liga o modo demonstração:

- uma faixa no topo explica a demo e entra com um clique em contas de exemplo;
- nenhum e-mail sai do servidor: cada mensagem fica como prévia em **Administração → Histórico e e-mails**;
- anexos enviados por visitantes não são guardados;
- todo dia às 3h (horário de Brasília) um cron apaga tudo e recria o cenário fictício (`lib/demo.ts`).

Contas de exemplo, se preferir entrar pelo formulário: `admin@demo.exemplo` / `demo-admin-2026` em `/admin`, e `ana@demo.exemplo` / `demo-voluntario` em `/participar`.

## Rodar localmente

Precisa de Node.js 22 e PostgreSQL.

```bash
npm ci
cp .env.example .env        # preencha DATABASE_URL e CRON_SECRET
npm run db:deploy           # aplica as migrações
npm run db:seed             # cria o cenário fictício
npm run dev                 # http://localhost:3000
npm test                    # testes do gerador de escala e afins
```

Para publicar sua própria demo na Vercel, configure `DATABASE_URL`, `CRON_SECRET`, `DEMO_MODE=true`, `EMAIL_MODE=preview` e `APP_URL`, rode as migrações e o seed apontando para o banco e faça o deploy. O `vercel.json` já agenda o reset diário.

---

Este repositório é uma cópia limpa, sem o histórico nem os dados do sistema em uso na igreja.
