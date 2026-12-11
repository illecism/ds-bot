# Releases

Loaders are pinned to the exact commit of each release, so a bookmark always loads the same code.

| Version | Commit | Build |
|---|---|---|
| 4.5.0 | 3b863f96ea80396084265b29e95623343af8289b | dist/v4.5.0/dsbot.min.js (beta; configurable Hybrid advisor, phone QA pending) |
| 4.4.0 | 7d517c003f55ebcdbc2dec500c452632e8e4d414 | dist/v4.4.0/dsbot.min.js (beta; progression reference, phone QA pending) |
| 4.3.0 | b5a5e6bb8cb2e07e9d247328075381e45e166364 | dist/v4.3.0/dsbot.min.js (beta; seasonal companion, phone QA pending) |
| 4.2.5 | f1826a1af36eb4dbc8ee0a15ebe7b38a07127dc2 | dist/v4.2.5/dsbot.min.js (beta; measurement and cache reliability, phone QA pending) |
| 4.2.4 | 4a868c82c05af4519362172a6edf991fecf1a0b0 | dist/v4.2.4/dsbot.min.js (beta; read-only Events dashboard, phone QA pending) |
| 4.2.3 | 1358a259cce37eb4683b5bddc2db4ea824a1c07e | dist/v4.2.3/dsbot.min.js (beta; weekly board adapter, phone QA pending) |
| 4.2.2 | 9e4627fbd1a3fff493ce071d0398ad4fe4f3839d | dist/v4.2.2/dsbot.min.js (beta; milestone detection, phone QA pending) |
| 4.2.1 | 2b420618c646d0505ab9384956f510344432b376 | dist/v4.2.1/dsbot.min.js (beta; movable panel, phone QA pending) |
| 4.2.0 | bc396ed0ba617562b9ca5d9ea060665b0e6ba9a8 | dist/v4.2.0/dsbot.min.js (beta; mobile redesign, phone QA pending) |
| 4.1.5 | 1797ba0d03bbb102dd529f5dbc8b8367646f9896 | dist/v4.1.5/dsbot.min.js (beta; phone QA pending) |
| 4.1.4 | 9bbb6871db95ae532f6f02c43fb7e8d579c556e9 | dist/v4.1.4/dsbot.min.js (beta; phone QA pending) |
| 4.1.3 | c64b10425f786b66df902e2f69355ce0d02e914a | dist/v4.1.3/dsbot.min.js (stable channel; 4.1.3 iPhone validation pending) |
| 4.1.2 | 2a0bd64cca16b83e0e5646fb8b08fb16e435626f | dist/v4.1.2/dsbot.min.js |
| 4.1.1 | 2b525d7a20353408ded334b2f73bd259c353dbc7 | dist/v4.1.1/dsbot.min.js (known working iPhone rollback) |
| 4.1.0 | d36b15b3306ea3fa3bab0e19ef527ff6066806a0 | dist/v4.1.0/dsbot.min.js |
| 4.0.1 | 4d993604e2698a302035cd2c3e1d0f45f5978e87 | dist/v4.0.1/dsbot.min.js |
| 4.0.0 | 2b525d7a20353408ded334b2f73bd259c353dbc7 | dist/v4.0.0/dsbot.min.js (rollback build, added with 4.1.1) |
| 3.0.0 | 1fc115f8c77821fe06a3783eeb1b60dba800584a | dist/v3.0.0/dsbot.min.js |

To pin a new release: commit and push its build, then point its loader at that commit with
`node tools/build.js src/dsbot-v4.js <version> <commit>`.
Tags are optional; you can add them on GitHub (Releases → Draft a new release → pick the commit).

- 4.5.1 beta: mobile stabilization, device QA pending. `20de93f70dc57a818ce0b02e26d37d99351369a3` — `dist/v4.5.1/dsbot.min.js`.

- 4.5.2 beta: primary manual event focus, device QA pending. `dbe5b703d0d2dc0290a89ad4b712d480b0c3b317` — `dist/v4.5.2/dsbot.min.js`.

- 4.5.3 beta: read-only equipment review, device QA pending. `7c309cf931b235d6fee05eca09e21db943b11110` — `dist/v4.5.3/dsbot.min.js`.

- 4.5.4 beta: explicit start on fresh load, settings preserved; device QA pending. `687302366ce680176ab2abaa65a3e5321a51ce64` — `dist/v4.5.4/dsbot.min.js`.
