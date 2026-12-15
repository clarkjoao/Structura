---
tags: [structura-architect]
max_turns: 40
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Quero desenhar a arquitetura do nosso sistema de agendamento de consultas médicas no Structura. Temos app mobile e web pros pacientes, um painel pros médicos, uma API em Node rodando no EKS, Postgres no RDS, lembretes por SMS saindo de uma fila SQS com um worker Lambda que chama o Twilio, e sincronizamos a agenda com o Google Calendar. Monta a solução completa pra mim.
