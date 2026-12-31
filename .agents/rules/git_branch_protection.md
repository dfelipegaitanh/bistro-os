# Regla de Protección de Ramas (`dev` → PR → `main`)

En **Bistro OS**, queda estrictamente prohibido hacer commits o pushes directos a `main`:

1. **Desarrollo exclusivamente en `dev` (o ramas feature salidas de `dev`).**
2. **Prohibido `git commit` directo en `main`:** ningún agente ni colaborador debe commitear sobre `main` (ni siquiera en worktrees temporales). Todo cambio hacia `main` entra exclusivamente por **Pull Request** desde `dev` o una rama feature, revisado y fusionado por `@dfelipegaitanh` (ver `.github/CODEOWNERS`).
3. **Prohibido `git push` directo a `main`:** usar únicamente `git push origin dev` (o la rama feature correspondiente).
4. **Guardrails locales obligatorios:** mantener activo el hook del repositorio con:
   ```bash
   git config core.hooksPath .githooks
   ```
   - `.githooks/pre-commit`: bloquea commits directos cuando `HEAD` está en `main`.
   - `.githooks/pre-push`: bloquea pushes directos a `refs/heads/main`.
5. **Aprobación explícita antes de commitear/pushear:** dejar cambios en el working tree salvo que el usuario pida explícitamente `commit` / `push` en ese turno.
