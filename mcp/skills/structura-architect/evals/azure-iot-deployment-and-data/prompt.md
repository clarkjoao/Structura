---
tags: [structura-architect]
max_turns: 40
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

We run an IoT telemetry platform on Azure: devices send readings to IoT Hub, an Azure Functions ingestion pipeline normalises them into Cosmos DB, and an App Service API serves dashboards to operators. Can you draw the deployment and the data model (devices, readings, sites, alerts) in Structura?
