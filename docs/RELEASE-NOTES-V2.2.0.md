# Anime Local Manager V2.2.0 Bêta stable

**Publication en préparation — 1er décembre 2026.** La recette utilisateur et les 194 suites du commit `f93a644` ont réussi, y compris les aperçus Windows/Linux et la compatibilité des profils 2.1.3 → 2.2.0. La publication des binaires de distribution reste conditionnée au contrôle final de l'installateur, notamment le remplacement en place de la 2.1.3. La dernière version publique reste la V2.1.3 jusqu'à cette publication.

## Français

- ALM Cockpit : reprendre le visionnage, retrouver les animés à voir, suivre les saisons et les suites.
- Importer : reconnaissance des vidéos PC/NAS, correction des correspondances et des épisodes, association en masse ; import de listes libres avec sélection multiple et statut commun. Les associations locales restent privées sur l'appareil.
- Bibliothèque : menu Options compact ; gestion des sources dans Réglages, recherche, filtres et pagination.
- Actualités : lecture directe, navigation entre articles, filtrage par langue et historique paginé. Anime DNA : galeries de notes et jaquettes réutilisées.
- Communauté : grille d'amis, suggestions au thème ALM et choix du statut personnel avec validation explicite.
- Stockage : écritures SQLite réduites, migration persistante du cache RSS, sauvegardes conservées et protection des profils migrés. Progression de mise à jour plus explicite et durcissement des contrôles de sécurité.

## English

- ALM Cockpit: resume watching, find planned anime, track seasons and missing sequels.
- Import: PC/NAS video recognition, manual match and episode correction, bulk linking; free-form lists with multi-selection and a shared status. Local associations remain private on the device.
- Library: compact Options menu; viewing-source management in Settings with search, filters and pagination.
- News: direct reading, article navigation, language-specific history and pagination. Anime DNA: score galleries and reused covers.
- Community: adaptive friend grid, themed suggestions and explicit confirmation of personal status.
- Storage: fewer SQLite writes, persistent legacy RSS migration, preserved backups and migrated-profile protection. Clearer update progress and hardened security checks.

## Español

- ALM Cockpit: retoma la reproducción, consulta los pendientes y sigue temporadas y secuelas.
- Importación: reconocimiento de vídeos del PC/NAS, corrección de coincidencias y episodios, vinculación múltiple e importación de listas libres con estado común. Las asociaciones locales permanecen privadas.
- Biblioteca: menú Opciones compacto; fuentes en Ajustes con búsqueda, filtros y paginación.
- Noticias: lectura directa, navegación, filtro de idioma e historial paginado. Anime DNA: galerías de notas y reutilización de portadas.
- Comunidad: cuadrícula de amigos, sugerencias integradas y confirmación explícita del estado personal.
- Almacenamiento: menos escrituras SQLite, migración persistente de RSS, copias de seguridad conservadas y protección del perfil migrado. Actualizaciones más claras y controles de seguridad reforzados.

## Deutsch

- ALM Cockpit: Wiedergabe fortsetzen, geplante Anime, Staffeln und Fortsetzungen verfolgen.
- Import: PC/NAS-Videos erkennen, Zuordnungen und Episoden korrigieren, mehrere Dateien oder Listeneinträge mit gemeinsamem Status übernehmen. Lokale Zuordnungen bleiben auf dem Gerät.
- Bibliothek: kompaktes Optionsmenü; Quellenverwaltung in den Einstellungen mit Suche, Filtern und Seiten.
- Nachrichten: direkt lesen, zwischen Artikeln wechseln, Sprachfilter und Seitenverlauf. Anime DNA: Bewertungsgalerien und wiederverwendete Cover.
- Community: anpassbares Freundesraster, integrierte Vorschläge und ausdrückliche Bestätigung des eigenen Status.
- Speicher: weniger SQLite-Schreibvorgänge, dauerhafte RSS-Migration, erhaltene Sicherungen und Schutz migrierter Profile. Klarerer Update-Fortschritt und verstärkte Sicherheitsprüfungen.

## 日本語

- ALM Cockpit：視聴再開、視聴予定、シーズンと続編の確認。
- インポート：PC/NAS の動画認識、候補と話数の手動修正、一括関連付け、自由形式リストの一括選択と状態設定。ローカルの関連付けは端末内に保持されます。
- ライブラリ：コンパクトなオプションメニュー、設定画面での視聴元管理、検索・絞り込み・ページ切替。
- ニュース：直接閲覧、記事間移動、言語別フィルターと履歴のページ切替。Anime DNA：評価別ギャラリーと画像の再利用。
- コミュニティ：フレンドのグリッド表示、ALM テーマの候補表示、自分の状態の明示的な確定。
- ストレージ：SQLite の不要な書き込み削減、旧 RSS キャッシュの永続的な移行、バックアップ保持と移行済みプロフィールの保護。更新進捗の改善とセキュリティ検証強化。

## Português (Brasil)

- ALM Cockpit: retome a reprodução, veja os animes planejados e acompanhe temporadas e continuações.
- Importação: reconhecimento de vídeos PC/NAS, correção de correspondências e episódios, associação em lote e listas livres com seleção múltipla e status comum. As associações locais permanecem no dispositivo.
- Biblioteca: menu Opções compacto; fontes nas Configurações com pesquisa, filtros e paginação.
- Notícias: leitura direta, navegação entre artigos, filtro de idioma e histórico paginado. Anime DNA: galerias por nota e reutilização de capas.
- Comunidade: grade de amigos, sugestões no tema ALM e confirmação explícita do status pessoal.
- Armazenamento: menos gravações SQLite, migração persistente de RSS, backups preservados e proteção dos perfis migrados. Progresso de atualização mais claro e verificações de segurança reforçadas.

## 简体中文

- ALM Cockpit：继续观看、查看待看动画、追踪新季度和续作。
- 导入：识别 PC/NAS 视频，手动修正匹配和集数，批量关联；自由格式列表支持多选与统一状态。本地关联仅保存在设备上。
- 收藏库：紧凑的选项菜单；在设置中管理观看来源，支持搜索、筛选和分页。
- 新闻：直接阅读、文章切换、语言筛选和历史分页。Anime DNA：评分画廊与封面复用。
- 社区：自适应好友网格、ALM 主题建议列表、明确确认个人观看状态。
- 存储：减少 SQLite 冗余写入、持久迁移旧 RSS 缓存、保留备份并保护已迁移配置。更新进度更清晰，安全检查进一步加强。

## Validation technique / Technical validation

- Electron 45.5.0, Node.js 24.22.3, Chromium 156.0.8078.109.
- [CI candidate validée : 194 suites, sécurité, aperçus Windows/Linux et migration de profil](https://github.com/Gentil-Robot/Anime-Local-Manager/actions/runs/46510258830).
- Audit npm production sans vulnérabilité détectée lors de cette CI ; six alertes modérées dans l'outillage de compilation (minimatch, CVE-2026-118764). Pas de mise à niveau forcée non testée.
- [Recette complète VM](RECETTE-V220-VM-TEST.md).
- Les mesures CPU/RAM ne constituent pas un critère bloquant. La zone DNS Cloudflare n'a pas pu être réauditée intégralement.
- La distribution est une prépublication GitHub (canal bêta). Conserver le tag et l'installateur 2.1.3 pour la récupération ; ne publier qu'un installateur vérifié accompagné de son rapport et de ses empreintes SHA-256.

### Correctif de l'outillage — 1er décembre 2026
Le premier build de distribution a été correctement bloqué par CVE-2026-137199 (cross-spawn 7.0.6). Verrouillage ciblé sur 7.1.2, qui inclut également la correction GHSA-w3gc-668g-rf8f et la réparation de compatibilité Windows de cette version. Les deux dépendances parentes admettent cette version 7.x ; aucune dépendance de production, aucun moteur Electron/Node et aucun code applicatif ne sont modifiés. Le workflow vérifie les métadonnées officielles npm avant construction et maintient l'audit bloquant. La validation finale reste conditionnée au succès du nouveau build.
