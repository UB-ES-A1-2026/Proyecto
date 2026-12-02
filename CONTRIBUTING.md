# Cómo trabajamos con Git (GitFlow)

Usamos **GitFlow**, con tres ramas permanentes:

- **`main`**: solo contiene versiones entregadas, es decir, lo que se enseña en cada demo. Cada versión lleva una etiqueta (`sprint-0`, `sprint-1`…).
- **`develop`**: la rama de integración. Aquí solo entran **historias de usuario completas** y probadas, así que siempre compila y pasa los tests.
- **`staging`**: preproducción (US-12.03). Recibe `develop` al final de cada sprint, se despliega sola en un entorno igual que producción y allí se prueba antes de pasar a `main`.

Cada historia de usuario, spike o requisito técnico (`TR-NN`, ver la regla 11) se desarrolla en su propia rama `feature/`, que sale de `develop`. Cada tarea de esa historia se hace en una rama corta `task/` que sale de la rama de la historia y vuelve a ella mediante un Pull Request revisado. Cuando la historia está completa, se hace *rebase* sobre `develop`, se vuelve a probar y entra en `develop` con un *merge commit*. **Nunca se hace *squash***, para no perder el historial de las ramas. Al final del sprint, `develop` pasa a `staging`, se prueba en preproducción y solo entonces `staging` pasa a `main`.

> **Cambios respecto a versiones anteriores**
> - Sprint 3 (TR-10, #451), tras la corrección del profesor en la demo del Sprint 2: **lo técnico ya no es una historia de usuario.** Las US-12.01, US-12.02 y US-12.03 no debían serlo, porque no aportan nada a ningún usuario. Ahora lo técnico es una tarea de la historia que lo necesita y, si no lo necesita ninguna, un requisito técnico (`TR-NN`) de EP-12, sin «Como… quiero…». Además, cada historia es de **una sola persona** y empieza diciendo **dónde ocurre** (la pantalla y la historia de la que forma parte). El check «Metodología» acepta `TR-NN`.
> - Sprint 2 (US-12.03, #276): la rama `release/sprint-<N>` desaparece y la sustituye la rama fija `staging`. `develop` pasa a `staging` por PR, un push a `staging` despliega un entorno de preproducción (con su propia base de datos, en otra cuenta) y, con todo probado, `staging` pasa a `main`. Así producción recibe exactamente lo que se probó.
> - Sprint 0 (#20): pasamos de GitHub Flow a GitFlow para separar la integración diaria (`develop`) de la versión que se entrega en cada demo (`main`).
> - Sprint 2 (US-12.02, #275), tras la corrección del profesor en la demo del Sprint 1: solo se crean ramas para historias (o spikes). El trabajo técnico sin pantalla también era una historia (US-12.xx; se corrigió en el Sprint 3, ver arriba), y una pieza suelta (una tabla, una migración, estilos) es una tarea de la primera historia que la usa. Las ramas y los commits llevan el código de su historia (`US-04.01`), para que cada punto del network graph diga a qué historia pertenece, y el check «Metodología» del CI lo comprueba en cada PR.
> - Sprint 1 (#160), tras la corrección del profesor en la demo del Sprint 0: antes usábamos una rama por tarea que entraba en `develop` con *squash*. Eso dejaba en `develop` funcionalidades a medias (por ejemplo, el formulario de registro llegó antes que su endpoint) y borraba el historial de cada rama. Ahora la rama es por historia, las tareas se integran dentro de ella y todo se fusiona sin *squash*.

## Diagrama

```mermaid
gitGraph
  commit id: "Initial commit"
  branch develop
  checkout develop
  commit id: "release sprint-0"
  branch feature/US-02.01-publicar-objeto
  checkout feature/US-02.01-publicar-objeto
  branch task/US-02.01-14-endpoint-publicar
  checkout task/US-02.01-14-endpoint-publicar
  commit id: "feat(api): POST /objetos"
  commit id: "test(api): validaciones"
  checkout feature/US-02.01-publicar-objeto
  merge task/US-02.01-14-endpoint-publicar id: "PR tarea #14"
  branch task/US-02.01-13-formulario-publicar
  checkout task/US-02.01-13-formulario-publicar
  commit id: "feat(web): formulario"
  checkout feature/US-02.01-publicar-objeto
  merge task/US-02.01-13-formulario-publicar id: "PR tarea #13"
  checkout develop
  merge feature/US-02.01-publicar-objeto id: "PR historia #50"
  branch staging
  checkout staging
  commit id: "despliegue a preproducción"
  branch bugfix/US-02.01-120-ajuste-demo
  checkout bugfix/US-02.01-120-ajuste-demo
  commit id: "fix: ajuste demo"
  checkout staging
  merge bugfix/US-02.01-120-ajuste-demo id: "PR bugfix a staging"
  checkout main
  merge staging tag: "sprint-1"
  checkout develop
  merge bugfix/US-02.01-120-ajuste-demo id: "PR bugfix a develop"
```

## Tipos de rama

| Rama | Para qué | Sale de | Vuelve a (por PR) | Forma de merge | Ejemplo |
|---|---|---|---|---|---|
| `main` | Versión entregada en cada demo | — | — | — | — |
| `develop` | Integración: solo historias completas | `main` (una sola vez) | — | — | — |
| `feature/<código>-<desc>` | Una historia, un spike o un requisito técnico. `<código>` = `US-XX.YY`, `SP-NN` o `TR-NN` | `develop` | `develop` | Merge commit, tras *rebase* | `feature/US-02.01-publicar-objeto` |
| `task/<código>-<nº>-<desc>` | Una tarea de esa historia (o de ese spike o TR). `<código>` = el de la historia, `<nº>` = issue de la tarea | su `feature/` | su `feature/` | Merge commit | `task/US-02.01-14-endpoint-publicar` |
| `staging` | Preproducción: lo que se prueba antes de entregar. Se despliega sola en cada push | `develop` (una vez) | `main` | Merge commit | — |
| `bugfix/<código>-<nº>-<desc>` | Bug encontrado en `develop` (aún no entregado) o en preproducción. `<código>` = historia afectada, `<nº>` = issue del bug | `develop` (o `staging`, si se encontró en preproducción) | `develop`, o `staging` y después `develop` (regla 7) | Merge commit, tras *rebase* | `bugfix/US-01.1-120-validacion-email` |
| `release/sprint-<N>` | **Obsoleta desde US-12.03:** la sustituye `staging`. Ya no se crean | — | — | — | — |
| `hotfix/<código>-<nº>-<desc>` | Bug urgente en lo que ya está en `main` | `main` | `main` **y** `develop` | Merge commit | `hotfix/US-01.2-140-error-login` |

El código va tal cual (`US-04.01`, `SP-05`, `TR-10`); el resto, en minúsculas, con guiones y sin tildes. El `<nº>` es el del issue de GitHub. El check «Metodología» lo comprueba en cada PR (regla 11).

## Reglas

### 1. Nadie hace push directo a `main`, `staging` ni `develop`
- Todo entra por Pull Request con al menos **1 aprobación de otra persona** (nunca el autor).
- GitHub lo impone: `main`, `staging` y `develop` están protegidas con *rulesets* (Settings → Rules). En las tres, el PR con 1 aprobación es obligatorio y no se puede borrar la rama ni hacer *force push*; nadie se lo puede saltar, tampoco los administradores.

  | Rama | Ruleset | Forma de merge permitida |
  |---|---|---|
  | `develop` | `proteger-rama-develop` | Solo *Create a merge commit* (`feature/`, `bugfix/` y `hotfix/`) |
  | `staging` | `proteger-rama-staging` | Solo *Create a merge commit* (`develop` y `bugfix/`) |
  | `main` | `proteger-rama-main` | Solo *Create a merge commit* (`staging` y `hotfix/`) |

  En las tres, además, el PR solo se puede mergear con los checks obligatorios en verde: «Backend», «Frontend», «E2E», «gitleaks» y «Metodología».
- `develop` es la rama por defecto del repositorio, para que los PRs se abran contra ella.
- Las ramas `feature/` no están protegidas por GitHub (hace falta poder hacer `--force-with-lease` después del *rebase*), pero se trabajan igual: nadie hace commits directos en ellas, todo entra desde ramas `task/` por PR.

### 2. Una rama `feature/` por historia
- La crea el responsable de la historia (o la primera persona que empieza una de sus tareas) desde `develop` actualizado, con el **código de la historia** (`US-XX.YY`, `SP-NN` o `TR-NN`), no el de una tarea. Antes de crearla, comprueba que no existe ya (`git ls-remote --heads origin "feature/US-XX.YY-*"`): **una sola rama por historia**, también si ya entró en `develop` y falta algo (eso es un bug o una historia nueva).
- Vive mientras dure la historia. Si una historia no cabe en el sprint, se parte en historias más pequeñas en la planning.
- Si la historia solo tiene una tarea, se puede trabajar directamente en la rama `feature/`, sin rama `task/`.

### 3. Una rama `task/` por tarea
- Sale de la rama `feature/` de su historia, actualizada, y dura **poco (1-3 días)**.
- Mantenla al día con la rama de la historia: `git rebase origin/feature/<código>-<desc>` (es tu rama, así que puedes reescribirla).
- PR hacia la rama `feature/` de la historia, revisado por otra persona y con *Create a merge commit*.
- Si tu tarea necesita algo de otra tarea de la misma historia, espera a que esté en la rama de la historia. No crees ramas a partir de ramas de otras personas.

### 4. Integrar una historia en `develop`: rebase, tests y merge
Cuando todas las tareas de la historia están en su rama `feature/` (no queda ningún PR de tarea abierto):

1. **Rebase sobre `develop`**: `git fetch origin && git rebase --rebase-merges origin/develop`. Con `--rebase-merges` se conservan los merges de cada tarea; sin él, Git los aplana y se pierde la información de las ramas.
2. **Tests después del rebase**: `npm run lint`, `npm run test:coverage` y `npm run build` en `backend/` y `frontend/`, y los e2e de la historia en `e2e/`. Si algo falla, se arregla en la rama de la historia antes de seguir.
3. **Subir la rama reescrita**: `git push --force-with-lease`. Nunca `--force` a secas: `--force-with-lease` falla si alguien ha subido algo que no tienes.
4. **PR de `feature/` a `develop`**, con CI en verde (cuando exista), 1 aprobación y **Create a merge commit**.
5. Se borra la rama y se cierra el issue de la historia.

El rebase reescribe la rama de la historia: avisa al equipo antes de hacerlo, porque cualquier rama `task/` que siga abierta tendría que rehacerse. Después del rebase, quien tuviera la rama de la historia en local no debe hacer `git pull` (mezclaría la versión antigua con la nueva): la borra y la vuelve a crear desde el remoto.

```bash
git fetch origin
git switch develop
git branch -D feature/US-02.01-publicar-objeto   # solo la copia local; la del remoto no se toca
git switch feature/US-02.01-publicar-objeto      # se crea de nuevo desde origin/feature/US-02.01-publicar-objeto
```

### 5. Commits
Formato [Conventional Commits](https://www.conventionalcommits.org/es/) con el código de la historia: `tipo(ámbito): <código> descripción en presente (#issue)`

| Tipo | Para qué |
|---|---|
| `feat` | Funcionalidad nueva |
| `fix` | Corregir un bug |
| `docs` | Documentación |
| `test` | Tests |
| `refactor` | Mejorar código sin cambiar comportamiento |
| `chore` | Configuración, dependencias, Docker |
| `style` | Formato, sin cambiar el código |
| `perf` | Mejorar el rendimiento |
| `build` | Compilación y empaquetado |
| `ci` | Workflows de GitHub Actions |

```
feat(db): US-05.01 tablas de puntos de recogida y entregas (#281)
feat(web): US-05.01 selector de modo y hora de entrega (#282)
test(e2e): US-05.01 los tres modos de entrega (#283)
docs(adr): SP-05 armario del barrio con QR (#94)
```

- Commits pequeños y frecuentes, cada uno con un cambio coherente. Como ya no hay *squash*, cada commit queda en `develop`: el mensaje tiene que tener sentido por sí solo y el código de cada commit tiene que compilar.
- El `<código>` es el de la historia de la rama (`US-05.01`): al pasar el ratón por un punto del network graph se ve a qué historia pertenece. El `(#issue)` es el de la **tarea**.
- **Cada persona hace commits con su propia cuenta**: el email de `git config user.email` debe ser el de tu cuenta de GitHub; si no, el commit no aparece como tuyo.

### 6. Pull Requests
1. **Base del PR:** la rama `feature/` de su historia para `task/`; `develop` para `feature/` y `bugfix/` (de `develop`); `staging` para `develop` y para los `bugfix/` encontrados en preproducción; `main` para `staging` y `hotfix/`.
2. Título con el mismo formato que los commits. El PR de una historia lleva su código: `feat(objetos): US-02.01 Publicar un objeto (#50)`.
3. Issues en la descripción. GitHub solo cierra un issue con `Closes #<nº>` cuando **ese PR** se mergea en la rama por defecto (`develop`); en un PR hacia otra rama no hace nada, ni entonces ni después.
   - PR de tarea (`task/` → `feature/`): `Parte de #<nº historia>` y el número de la tarea en el título. Su issue se queda abierto hasta que la historia entra en `develop`.
   - PR de historia (`feature/` → `develop`): un `Closes` por la historia **y por cada una de sus tareas**, por ejemplo `Closes #50, closes #13, closes #14`.
   - PR de `bugfix/` o `hotfix/`: `Closes #<nº del bug>`. El bug se crea antes con la plantilla «Bug» y el PR incluye el test que lo reproduce; el check «Test del arreglo» lo comprueba (#272).
4. Rellena la plantilla (criterios de aceptación, tests, capturas si hay UI, casilla de IA).
5. **Revisa otra persona del equipo** (nunca el autor). Como mínimo 1 aprobación.
6. El CI tiene que estar en verde (cuando exista el CI): en los PRs de tarea y en el de la historia.
7. Forma de integrar: siempre **Create a merge commit**. Nunca *Squash and merge* ni *Rebase and merge*. Tras el merge se borra la rama (salvo `main`, `develop` y `staging`; y un `bugfix/` encontrado en preproducción, que se borra solo cuando también está mergeado en `develop`, regla 7).

### 7. Final de cada sprint (preproducción)
1. Cuando todas las historias del sprint están en `develop`, una persona abre un PR de `develop` a `staging`. Tiene que pasar el CI y recibir 1 aprobación de otra persona.
2. Al mergearlo, GitHub Actions despliega el backend y el frontend de preproducción, aplica las migraciones en su base de datos, carga los datos de demo y ejecuta el smoke test e2e contra la URL de preproducción. Si algo falla, el workflow queda en rojo y **no se abre el PR a `main`** hasta arreglarlo.
3. Con el despliegue en verde, se prueban a mano las historias del sprint en preproducción.
4. Si algo falla: se abre el bug con la plantilla. Un bug encontrado en preproducción se arregla en `bugfix/US-XX.YY-<nº>-<desc>`, creada desde `staging`. Se abre un PR a `staging` (CI y 1 aprobación) y, **sin borrar esa rama `bugfix/`**, un segundo PR de la misma rama a `develop` (CI y 1 aprobación) para que el arreglo no se pierda. Solo cuando están mergeados los dos se borra. Nunca se mergea `staging` en `develop`. Cada merge en `staging` vuelve a desplegar y a lanzar el smoke test.
5. Con todo bien, PR de `staging` a `main` (CI y 1 aprobación). Tras el merge, se etiqueta en `main`: `git tag sprint-<N>` y `git push origin sprint-<N>`. El despliegue a producción es automático.
6. Lo que no esté en `main` al final del sprint no está entregado: vuelve al backlog. Una historia a medias se queda en su rama `feature/`, fuera de `develop`.

### 8. Despliegue
- Vercel y Render despliegan **producción desde `main`**: la URL pública se actualiza en cada release o hotfix, no con cada tarea.
- **Preproducción se despliega desde `staging`**, en otra cuenta, con otra base de datos y otros secretos (`docs/despliegue.md`). Producción recibe exactamente lo que se probó allí.
- Las previews de Vercel se generan en los PR hacia `develop` y `main` y sirven para revisar antes del merge.

### 9. Tablero (GitHub Project)
| Momento | Columna |
|---|---|
| Creas la rama `task/` y empiezas | In progress (la tarea; la historia también, si es la primera) |
| Abres el PR de la tarea | Test |
| PR de la tarea mergeado en la rama de la historia | Result |
| Historia mergeada en `develop` | Done (la historia y todas sus tareas) |

### 10. Código generado con IA
Si una parte del código la ha generado una IA, indícalo en el PR (casilla de la plantilla) y, si es un bloque grande, con un comentario en el código, por ejemplo:

```
// Generado con asistencia de IA (Claude) – revisado por <nombre>, <fecha>
```

La revisión humana en el PR es obligatoria igualmente.

### 11. Todo va dentro de una historia, un spike o un requisito técnico, y el CI lo comprueba
- **Solo se crean ramas para historias, spikes o requisitos técnicos** (correcciones del profesor en las demos de los Sprints 1 y 2). Una tabla, una migración, unos estilos o unos datos de ejemplo no tienen rama propia: son una tarea de la primera historia que los usa.
- **Lo técnico nunca es una historia de usuario** (demo del Sprint 2). Una historia aporta algo a una persona que usa Rentit; crear `staging`, medir los tests o comprobar las ramas, no. Para decidir qué es:
  1. Si una historia lo necesita (el servicio de correo de los avisos, una tarea programada, una tabla), es una **tarea de esa historia**.
  2. Si no lo necesita ninguna (el CI, un entorno, una métrica), es un **requisito técnico** `TR-NN` de EP-12, con la plantilla «Requisito técnico»: qué hay que hacer, por qué ahora y criterios de aceptación, sin «Como… quiero…». Lleva su rama `feature/TR-NN-<desc>`.
- **Cada historia es de una sola persona y hace una sola cosa** (demo del Sprint 2). Empieza por «Dónde ocurre»: la pantalla y la historia de la que forma parte (por ejemplo, «en el paso "Entrega" de "Publicar un objeto", US-02.01»). Si la hacen dos personas (el propietario al publicar y el arrendatario al alquilar) o tiene dos partes (la campana y los correos), son dos historias. Se parten en la planning, antes de crear las tareas.
- El check **«Metodología»** (`.github/workflows/metodologia.yml`, que ejecuta `.github/scripts/metodologia.mjs`) comprueba en **todos** los PR, vayan a la rama que vayan, que la rama corresponde a su destino y que cada commit lleva el código de su historia, spike o requisito técnico. Si falla, dice qué cambiar:
  - **Rama mal nombrada:** renómbrala antes de abrir el PR (`git branch -m` y sube la nueva). Si el PR ya existe, GitHub lo cierra al renombrar la rama: abre otro y enlaza el viejo.
  - **Commits sin código:** reescríbelos en tu rama (`git rebase -i` y *reword*) y súbela con `git push --force-with-lease`.
- En local, antes de abrir el PR: `node .github/scripts/metodologia.mjs --rama <tu rama> --destino <destino> --commit "<mensaje>"`.

## Definition of Done
Una historia está terminada cuando:
- [ ] Cumple sus criterios de aceptación.
- [ ] Tiene tests (unitarios y/o e2e) y pasan **después del rebase sobre `develop`**, sin bajar la cobertura del mínimo (#272).
- [ ] Cada tarea y la propia historia están revisadas y aprobadas por otra persona en un PR.
- [ ] Está mergeada en `develop` sin *squash* (y, al final del sprint, probada en preproducción y entregada en `main`).
- [ ] Funciona en el entorno desplegado (a partir del Sprint 1).
- [ ] La página de ayuda está actualizada si cambia algo visible para el usuario.

## Chuleta de comandos

```bash
# 1. Crear la rama de la historia (una vez por historia)
git switch develop
git pull
git switch -c feature/US-02.01-publicar-objeto
git push -u origin feature/US-02.01-publicar-objeto

# 2. Crear la rama de tu tarea desde la de la historia
git fetch origin
git switch -c task/US-02.01-14-endpoint-publicar origin/feature/US-02.01-publicar-objeto

# 3. Trabajar y hacer commits
git add .
git commit -m "feat(api): US-02.01 endpoint para publicar un objeto (#14)"

# 4. Traer lo último de la historia a tu tarea
git fetch origin
git rebase origin/feature/US-02.01-publicar-objeto

# 5. Subir la tarea y abrir el PR contra la rama de la historia
git push -u origin task/US-02.01-14-endpoint-publicar      # tras un rebase: git push --force-with-lease
gh pr create --base feature/US-02.01-publicar-objeto --fill

# 6. Historia completa: rebase sobre develop, tests y PR a develop
git switch feature/US-02.01-publicar-objeto
git pull
git fetch origin
git rebase --rebase-merges origin/develop
(cd backend && npm run lint && npm run test:coverage && npm run build)
(cd frontend && npm run lint && npm run test:coverage && npm run build)
git push --force-with-lease
gh pr create --base develop --title "feat(objetos): US-02.01 Publicar un objeto (#50)"

# Final del sprint (una persona): develop → staging → main
gh pr create --base staging --head develop --title "release: sprint 1 a preproducción"
# ...se prueba en preproducción; un bug se arregla en bugfix/ desde staging, con PR a staging y, de la misma rama, otro PR a develop (no se borra hasta entonces)...
gh pr create --base main --head staging --title "release: sprint 1"
```
