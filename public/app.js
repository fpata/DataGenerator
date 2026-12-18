(() => {
  const state = {
    appConfig: {
      maxRowsPerTable: 100000,
      defaultRowsPerTable: 10,
      defaultSeed: 42,
      defaultNullProbability: 0.08,
      defaultDateLiteralMode: 'iso',
      defaultIdentifierStyle: 'unquoted',
      defaultIncludeComments: true,
      defaultIncludeDeleteHeader: false,
      defaultIncludeCommit: true,
      defaultUseSchemaDefaults: true,
      defaultEnforceInferredFks: true,
      maxDisplaySqlLines: 350,
      allowDirectDbLoad: true,
      aiEnabled: false,
      aiModel: 'gemini-2.5-flash-lite'
    },
    activeConnection: null,
    samples: {},
    sampleConnectionFile: null,
    tables: [],
    insertionOrder: [],
    tableRowCounts: {},
    excludedTables: new Set(),
    columnDefaults: {},
    columnRanges: {},
    columnLengths: {},
    builderTables: [
      {
        name: 'custom_table',
        fields: [
          { name: 'id', dataType: 'INTEGER', size: '', isPrimaryKey: true, notNull: true, isUnique: true, defaultValue: '' },
          { name: 'full_name', dataType: 'VARCHAR', size: '100', isPrimaryKey: false, notNull: true, isUnique: false, defaultValue: '' },
          { name: 'email', dataType: 'VARCHAR', size: '150', isPrimaryKey: false, notNull: false, isUnique: true, defaultValue: '' },
          { name: 'created_at', dataType: 'TIMESTAMP', size: '', isPrimaryKey: false, notNull: false, isUnique: false, defaultValue: '' }
        ]
      }
    ],
    activeBuilderTableIdx: 0,
    lastResult: null,
    activeScope: '__ALL__'
  };

  // DOM Elements
  const schemaTextarea = document.getElementById('schema-textarea');
  const connTextarea = document.getElementById('conn-textarea');
  const schemaDropzone = document.getElementById('schema-dropzone');
  const schemaFileInput = document.getElementById('schema-file-input');
  const schemaBrowseBtn = document.getElementById('schema-browse-btn');
  const schemaFileName = document.getElementById('schema-file-name');

  const connDropzone = document.getElementById('conn-dropzone');
  const connFileInput = document.getElementById('conn-file-input');
  const connBrowseBtn = document.getElementById('conn-browse-btn');
  const connFileName = document.getElementById('conn-file-name');

  const parseSchemaBtn = document.getElementById('parse-schema-btn');
  const clearSchemaBtn = document.getElementById('clear-schema-btn');
  const parseConnBtn = document.getElementById('parse-conn-btn');
  const clearConnBtn = document.getElementById('clear-conn-btn');
  const loadSampleConnBtn = document.getElementById('load-sample-conn-btn');

  const builderTableTabs = document.getElementById('builder-table-tabs');
  const builderAddTableBtn = document.getElementById('builder-add-table-btn');
  const builderImportBtn = document.getElementById('builder-import-btn');
  const builderTableNameInput = document.getElementById('builder-table-name');
  const builderDeleteTableBtn = document.getElementById('builder-delete-table-btn');
  const builderFieldsTbody = document.getElementById('builder-fields-tbody');
  const builderAddFieldBtn = document.getElementById('builder-add-field-btn');
  const parseTabularBtn = document.getElementById('parse-tabular-btn');
  const clearTabularBtn = document.getElementById('clear-tabular-btn');

  const downloadExcelTemplateBtn = document.getElementById('download-excel-template-btn');
  const excelDropzone = document.getElementById('excel-dropzone');
  const excelFileInput = document.getElementById('excel-file-input');
  const excelBrowseBtn = document.getElementById('excel-browse-btn');
  const excelFileName = document.getElementById('excel-file-name');
  const parseExcelBtn = document.getElementById('parse-excel-btn');
  const clearExcelBtn = document.getElementById('clear-excel-btn');

  const inputAlert = document.getElementById('input-alert');
  const schemaInspector = document.getElementById('schema-inspector');
  const selectedTableCountEl = document.getElementById('selected-table-count');
  const tableCountEl = document.getElementById('table-count');
  const insertionOrderEl = document.getElementById('insertion-order');
  const tablesListEl = document.getElementById('tables-list');
  const expandAllTablesBtn = document.getElementById('expand-all-tables-btn');
  const collapseAllTablesBtn = document.getElementById('collapse-all-tables-btn');
  const applyDefaultRowsBtn = document.getElementById('apply-default-rows-btn');
  const treeMasterCheckbox = document.getElementById('tree-master-checkbox');
  const tableFilterInput = document.getElementById('table-filter-input');
  const optRowsInput = document.getElementById('opt-rows');

  const generateBtn = document.getElementById('generate-btn');
  const loadDbBtn = document.getElementById('load-db-btn');
  const previewLoadDbBtn = document.getElementById('preview-load-db-btn');
  const dbLoadAlert = document.getElementById('db-load-alert');
  const previewDbLoadAlert = document.getElementById('preview-db-load-alert');
  const genSummary = document.getElementById('gen-summary');
  const relationshipsSection = document.getElementById('relationships-section');
  const relSummaryBadge = document.getElementById('rel-summary-badge');
  const relationshipsList = document.getElementById('relationships-list');
  const compatSection = document.getElementById('compat-section');
  const compatGrid = document.getElementById('compat-grid');
  const sqliteLiveBadge = document.getElementById('sqlite-live-badge');

  const outputSection = document.getElementById('output-section');
  const previewWorkspace = document.getElementById('preview-workspace');
  const previewReadyBadge = document.getElementById('preview-ready-badge');
  const previewSummaryText = document.getElementById('preview-summary-text');
  const scopeTableSelect = document.getElementById('scope-table-select');
  const scopeCaption = document.getElementById('scope-caption');
  const previewTableControls = document.getElementById('preview-table-controls');
  const goToSetupBtn = document.getElementById('go-to-setup-btn');
  const backToSetupBtn = document.getElementById('back-to-setup-btn');
  const emptyOutput = document.getElementById('empty-output');
  const sqlCodeEl = document.getElementById('sql-code');
  const previewTableSelect = document.getElementById('preview-table-select');
  const previewTableWrap = document.getElementById('preview-table-wrap');

  const copySqlBtn = document.getElementById('copy-sql-btn');
  const downloadSqlBtn = document.getElementById('download-sql-btn');
  const downloadCsvBtn = document.getElementById('download-csv-btn');
  const downloadJsonBtn = document.getElementById('download-json-btn');
  const savePresetBtn = document.getElementById('save-preset-btn');
  const loadPresetBtn = document.getElementById('load-preset-btn');
  const importPresetInput = document.getElementById('import-preset-input');
  const aiStatusBadge = document.getElementById('ai-status-badge');
  const aiEnrichBtn = document.getElementById('ai-enrich-btn');
  const aiRulesInput = document.getElementById('ai-rules-input');
  const aiRulesBtn = document.getElementById('ai-rules-btn');
  const aiAlert = document.getElementById('ai-alert');
  const emptyTablesState = document.getElementById('empty-tables-state');
  const stepBadgeSource = document.getElementById('step-badge-source');
  const stepBadgeConfigure = document.getElementById('step-badge-configure');
  const optionsTableSummary = document.getElementById('options-table-summary');
  const nextToOptionsBtn = document.getElementById('next-to-options-btn');
  const PRESET_STORAGE_KEY = 'ansi_sql_generator_preset_v1';

  function switchStep(stepName) {
    document.querySelectorAll('.step-item[data-step]').forEach(btn => {
      const isTarget = btn.dataset.step === stepName;
      btn.classList.toggle('active', isTarget);
      btn.setAttribute('aria-selected', isTarget ? 'true' : 'false');
    });
    document.querySelectorAll('.step-pane').forEach(p => p.classList.remove('active'));
    document.getElementById(`step-pane-${stepName}`)?.classList.add('active');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function setStepCompleted(stepName, completed) {
    const btn = document.querySelector(`.step-item[data-step="${stepName}"]`);
    if (btn) btn.classList.toggle('completed', Boolean(completed));
  }

  document.querySelectorAll('.step-item[data-step]').forEach(btn => {
    btn.addEventListener('click', () => switchStep(btn.dataset.step));
  });
  document.querySelectorAll('[data-go-step]').forEach(btn => {
    btn.addEventListener('click', () => switchStep(btn.dataset.goStep));
  });
  goToSetupBtn.addEventListener('click', () => switchStep('options'));
  backToSetupBtn.addEventListener('click', () => switchStep('options'));

  function showAlert(message, type = 'error') {
    inputAlert.textContent = message;
    inputAlert.className = `alert ${type}`;
  }

  function clearAlert() {
    inputAlert.className = 'alert hidden';
    inputAlert.textContent = '';
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Lightweight ANSI SQL syntax highlighter
  function highlightSql(sql) {
    return sql
      .split('\n')
      .map(line => {
        if (line.trim().startsWith('--')) {
          return `<span class="tok-comment">${escapeHtml(line)}</span>`;
        }
        // Tokenize strings vs non-strings so we don't highlight keywords inside strings
        const parts = [];
        let i = 0;
        while (i < line.length) {
          if (line[i] === "'") {
            let j = i + 1;
            while (j < line.length) {
              if (line[j] === "'" && line[j + 1] === "'") {
                j += 2;
              } else if (line[j] === "'") {
                j++;
                break;
              } else {
                j++;
              }
            }
            parts.push(`<span class="tok-str">${escapeHtml(line.slice(i, j))}</span>`);
            i = j;
          } else {
            let j = i;
            while (j < line.length && line[j] !== "'") j++;
            let chunk = escapeHtml(line.slice(i, j));
            chunk = chunk
              .replace(/\b(INSERT|INTO|VALUES|UPDATE|SET|WHERE|AND|DELETE|FROM|COMMIT|DATE|TIMESTAMP|TIME)\b/g, '<span class="tok-kw">$1</span>')
              .replace(/\bNULL\b/g, '<span class="tok-null">NULL</span>')
              .replace(/\b(\d+(?:\.\d+)?)\b/g, '<span class="tok-num">$1</span>');
            parts.push(chunk);
            i = j;
          }
        }
        return parts.join('');
      })
      .join('\n');
  }

  // Setup input tabs
  document.querySelectorAll('.tab-btn[data-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn[data-tab]').forEach(b => {
        b.classList.remove('active');
        b.setAttribute('aria-selected', 'false');
      });
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
      btn.classList.add('active');
      btn.setAttribute('aria-selected', 'true');
      document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
      clearAlert();
    });
  });

  // Setup output tabs
  document.querySelectorAll('.tab-btn[data-out-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn[data-out-tab]').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.out-tab-content').forEach(c => c.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(`out-tab-${btn.dataset.outTab}`).classList.add('active');
    });
  });

  // Dropzone wiring helper
  function setupDropzone(dropzone, fileInput, browseBtn, fileNameEl, targetTextarea) {
    browseBtn.addEventListener('click', () => fileInput.click());

    const readFile = file => {
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        targetTextarea.value = reader.result;
        fileNameEl.textContent = `Loaded: ${file.name} (${(file.size / 1024).toFixed(1)} KB)`;
      };
      reader.readAsText(file);
    };

    fileInput.addEventListener('change', e => readFile(e.target.files[0]));

    dropzone.addEventListener('dragover', e => {
      e.preventDefault();
      dropzone.classList.add('drag-over');
    });
    dropzone.addEventListener('dragleave', () => dropzone.classList.remove('drag-over'));
    dropzone.addEventListener('drop', e => {
      e.preventDefault();
      dropzone.classList.remove('drag-over');
      if (e.dataTransfer.files && e.dataTransfer.files[0]) {
        readFile(e.dataTransfer.files[0]);
      }
    });
  }

  setupDropzone(schemaDropzone, schemaFileInput, schemaBrowseBtn, schemaFileName, schemaTextarea);
  setupDropzone(connDropzone, connFileInput, connBrowseBtn, connFileName, connTextarea);

  // Load app config from .env via /api/config
  async function loadAppConfig() {
    try {
      const res = await fetch('/api/config');
      if (!res.ok) return;
      const cfg = await res.json();
      state.appConfig = { ...state.appConfig, ...cfg };

      optRowsInput.max = String(state.appConfig.maxRowsPerTable);
      optRowsInput.value = String(state.appConfig.defaultRowsPerTable);
      document.getElementById('opt-seed').value = String(state.appConfig.defaultSeed);
      document.getElementById('opt-null-prob').value = String(Math.round(state.appConfig.defaultNullProbability * 100));
      document.getElementById('opt-date-mode').value = state.appConfig.defaultDateLiteralMode;
      document.getElementById('opt-ident-style').value = state.appConfig.defaultIdentifierStyle;
      document.getElementById('opt-comments').checked = Boolean(state.appConfig.defaultIncludeComments);
      document.getElementById('opt-delete').checked = Boolean(state.appConfig.defaultIncludeDeleteHeader);
      document.getElementById('opt-commit').checked = Boolean(state.appConfig.defaultIncludeCommit);
      document.getElementById('opt-inferred-fk').checked = Boolean(state.appConfig.defaultEnforceInferredFks);
      document.getElementById('opt-schema-defaults').checked = Boolean(state.appConfig.defaultUseSchemaDefaults);
      updateAiControlsState();
    } catch {
      // Fall back to built-in defaults
      updateAiControlsState();
    }
  }

  // Load samples from API
  async function loadSamples() {
    try {
      const res = await fetch('/api/samples');
      const data = await res.json();
      state.samples = data.schemas || {};
      state.sampleConnectionFile = data.sampleConnectionFile || null;

      // Preload E-Commerce sample so user has a working example immediately
      if (state.samples.ecommerce && !schemaTextarea.value.trim()) {
        schemaTextarea.value = state.samples.ecommerce.ddl;
      }
    } catch {
      // Ignore if offline during initial paint
    }
  }

  document.querySelectorAll('.btn-chip[data-sample]').forEach(btn => {
    btn.addEventListener('click', () => {
      const sample = state.samples[btn.dataset.sample];
      if (!sample) return;
      schemaTextarea.value = sample.ddl;
      schemaFileName.textContent = `Sample: ${sample.name}`;
      clearAlert();
    });
  });

  loadSampleConnBtn.addEventListener('click', () => {
    if (!state.sampleConnectionFile) return;
    connTextarea.value = state.sampleConnectionFile.content;
    connFileName.textContent = `Sample: ${state.sampleConnectionFile.filename}`;
    clearAlert();
    updateDirectDbLoadButtons();
  });

  clearSchemaBtn.addEventListener('click', () => {
    schemaTextarea.value = '';
    schemaFileName.textContent = '';
    clearAlert();
  });

  clearConnBtn.addEventListener('click', () => {
    connTextarea.value = '';
    connFileName.textContent = '';
    state.activeConnection = null;
    clearAlert();
    clearDbLoadAlert();
    updateDirectDbLoadButtons();
  });

  function updateAiControlsState() {
    const enabled = Boolean(state.appConfig.aiEnabled);
    const hasTables = state.tables.length > 0;
    if (enabled) {
      aiStatusBadge.className = 'live-badge ok';
      aiStatusBadge.textContent = `Gemini Ready (${state.appConfig.aiModel})`;
    } else {
      aiStatusBadge.className = 'live-badge warn';
      aiStatusBadge.textContent = 'Set GEMINI_API_KEY in .env to enable';
    }
    aiEnrichBtn.disabled = !enabled || !hasTables;
    aiRulesBtn.disabled = !enabled || !hasTables;
  }

  function showAiAlert(message, type = 'success') {
    aiAlert.textContent = message;
    aiAlert.className = `alert ${type}`;
  }

  function updateDirectDbLoadButtons() {
    const hasConn = Boolean(connTextarea.value.trim());
    const allowed = state.appConfig.allowDirectDbLoad !== false;
    const activeTables = state.tables.length - state.excludedTables.size;
    const show = hasConn && allowed;

    loadDbBtn.classList.toggle('hidden', !show);
    loadDbBtn.disabled = !show || activeTables === 0;
    previewLoadDbBtn.classList.toggle('hidden', !show);
    previewLoadDbBtn.disabled = !show || activeTables === 0;
  }

  function showDbLoadAlert(message, type = 'success') {
    for (const el of [dbLoadAlert, previewDbLoadAlert]) {
      if (!el) continue;
      el.textContent = message;
      el.className = `alert ${type}`;
    }
  }

  function clearDbLoadAlert() {
    for (const el of [dbLoadAlert, previewDbLoadAlert]) {
      if (!el) continue;
      el.textContent = '';
      el.className = 'alert hidden';
    }
  }

  connTextarea.addEventListener('input', () => {
    clearDbLoadAlert();
    updateDirectDbLoadButtons();
  });

  function updateTableSelectionSummary() {
    const totalCount = state.tables.length;
    const activeCount = totalCount - state.excludedTables.size;
    selectedTableCountEl.textContent = String(activeCount);
    tableCountEl.textContent = String(totalCount);

    // Sync tri-state master tree checkbox
    if (activeCount === 0) {
      treeMasterCheckbox.checked = false;
      treeMasterCheckbox.indeterminate = false;
    } else if (activeCount === totalCount) {
      treeMasterCheckbox.checked = true;
      treeMasterCheckbox.indeterminate = false;
    } else {
      treeMasterCheckbox.checked = false;
      treeMasterCheckbox.indeterminate = true;
    }

    const activeOrder = state.insertionOrder.filter(name => !state.excludedTables.has(name));
    insertionOrderEl.textContent = activeOrder.length > 0 ? activeOrder.join(' -> ') : '(none selected)';
    generateBtn.disabled = activeCount === 0;
    if (nextToOptionsBtn) nextToOptionsBtn.disabled = activeCount === 0;
    if (builderImportBtn) builderImportBtn.disabled = totalCount === 0;
    if (emptyTablesState) emptyTablesState.classList.toggle('hidden', totalCount > 0);

    // Sync vertical stepper badges & completion states
    setStepCompleted('source', totalCount > 0);
    setStepCompleted('configure', activeCount > 0);
    if (stepBadgeSource) {
      stepBadgeSource.textContent = `${totalCount} table${totalCount === 1 ? '' : 's'}`;
      stepBadgeSource.classList.toggle('hidden', totalCount === 0);
    }
    if (stepBadgeConfigure) {
      stepBadgeConfigure.textContent = `${activeCount}/${totalCount} selected`;
      stepBadgeConfigure.classList.toggle('hidden', totalCount === 0);
    }
    if (optionsTableSummary) {
      if (activeCount > 0) {
        optionsTableSummary.className = 'live-badge ok';
        optionsTableSummary.textContent = `${activeCount} / ${totalCount} table${totalCount === 1 ? '' : 's'} ready`;
      } else {
        optionsTableSummary.className = 'live-badge warn';
        optionsTableSummary.textContent = 'No tables selected';
      }
    }

    updateDirectDbLoadButtons();
    updateAiControlsState();
  }

  function renderSchemaInspector(tables, insertionOrder) {
    state.tables = tables;
    state.insertionOrder = insertionOrder;
    state.tableRowCounts = {};
    state.excludedTables = new Set();
    state.columnDefaults = {};
    state.columnRanges = {};
    state.columnLengths = {};
    tableFilterInput.value = '';

    const defaultRows = Number(optRowsInput.value) || 10;

    tablesListEl.innerHTML = tables
      .map(t => {
        const fkCount = (t.foreignKeys || []).length;
        const colsHtml = t.columns
          .map(c => {
            const tags = [];
            tags.push(`<span class="tag">${escapeHtml(c.rawType)}</span>`);
            if (c.isPrimaryKey) tags.push('<span class="tag tag-pk">PK</span>');
            if (c.foreignKey) {
              tags.push(`<span class="tag tag-fk">FK -> ${escapeHtml(c.foreignKey.refTable)}.${escapeHtml(c.foreignKey.refColumn)}</span>`);
            }
            if (c.isUnique && !c.isPrimaryKey) tags.push('<span class="tag tag-uq">UNIQUE</span>');
            if (!c.nullable && !c.isPrimaryKey) tags.push('<span class="tag tag-nn">NOT NULL</span>');

            const isBoolLike =
              c.category === 'boolean' ||
              (c.category === 'integer' && /^(is_?|has_?|can_?)[a-z]|^(active|enabled|disabled|deleted|verified|archived)$/i.test(c.name));
            const schemaDef = c.defaultValue && !c.defaultValue.isNull ? String(c.defaultValue.value) : '';
            const defPlaceholder = schemaDef
              ? `DEF: ${schemaDef}`
              : isBoolLike
                ? 'true/false'
                : 'Default...';
            const defKey = `${t.name}.${c.name}`;
            const defInput = !c.isPrimaryKey
              ? `<input type="text" class="col-default-input" data-col-default="${escapeHtml(defKey)}" placeholder="${escapeHtml(defPlaceholder)}" title="Optional fixed default value (e.g. true, false, 1, 0, USD, NULL, GETDATE())" />`
              : '';

            let rangeHtml = '';
            if (!c.isPrimaryKey && !c.foreignKey && !isBoolLike) {
              if (c.category === 'integer' || c.category === 'decimal') {
                const step = c.category === 'decimal' ? 'any' : '1';
                const minPh = c.min !== null && c.min !== undefined ? String(c.min) : 'Min';
                const maxPh = c.max !== null && c.max !== undefined ? String(c.max) : 'Max';
                rangeHtml = `<span class="col-range-group" title="Numeric range (min to max)"><input type="number" step="${step}" class="col-range-input" data-col-range-min="${escapeHtml(defKey)}" placeholder="${escapeHtml(minPh)}" /><span class="col-range-sep">–</span><input type="number" step="${step}" class="col-range-input" data-col-range-max="${escapeHtml(defKey)}" placeholder="${escapeHtml(maxPh)}" /></span>`;
              } else if (c.category === 'date' || c.category === 'timestamp') {
                rangeHtml = `<span class="col-range-group" title="Date range (from to)"><input type="date" class="col-range-input" data-col-range-min="${escapeHtml(defKey)}" /><span class="col-range-sep">–</span><input type="date" class="col-range-input" data-col-range-max="${escapeHtml(defKey)}" /></span>`;
              } else if (c.category === 'time') {
                rangeHtml = `<span class="col-range-group" title="Time range (from to)"><input type="time" class="col-range-input" data-col-range-min="${escapeHtml(defKey)}" /><span class="col-range-sep">–</span><input type="time" class="col-range-input" data-col-range-max="${escapeHtml(defKey)}" /></span>`;
              } else if (c.category === 'string') {
                const maxAllowed = c.length && c.length > 0 ? c.length : 4000;
                rangeHtml = `<input type="number" min="1" max="${maxAllowed}" class="col-length-input" data-col-length="${escapeHtml(defKey)}" placeholder="Len (${maxAllowed})" title="Generate exact character length (1–${maxAllowed})" />`;
              }
            }

            return `<div class="col-row"><span class="col-name">${escapeHtml(c.name)}</span><div class="col-meta">${tags.join('')}${rangeHtml}${defInput}</div></div>`;
          })
          .join('');

        return `
          <div class="tree-node" role="treeitem" aria-expanded="false" data-tree-node="${escapeHtml(t.name.toLowerCase())}">
            <div class="table-card" data-table-card="${escapeHtml(t.name)}">
              <div class="table-card-head">
                <div class="table-card-left">
                  <button type="button" class="accordion-toggle" data-accordion-btn="${escapeHtml(t.name)}" aria-label="Toggle columns for ${escapeHtml(t.name)}" title="Expand/collapse columns">&#9654;</button>
                  <label class="table-card-title" title="Include or exclude this table from SQL generation">
                    <input type="checkbox" checked data-table-include="${escapeHtml(t.name)}" />
                    <span class="table-name">${escapeHtml(t.name)}</span>
                    <span class="tag">${t.columns.length} cols</span>
                    ${fkCount > 0 ? `<span class="tag tag-fk">${fkCount} FK</span>` : ''}
                    <span class="tag tag-excluded hidden" data-excluded-badge="${escapeHtml(t.name)}">EXCLUDED</span>
                  </label>
                </div>
                <label class="table-row-override">
                  Records:
                  <input type="number" min="1" max="${state.appConfig.maxRowsPerTable}" value="${defaultRows}" data-table-rows="${escapeHtml(t.name)}" />
                </label>
              </div>
              <div class="accordion-body">
                <div class="col-list">${colsHtml}</div>
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    tablesListEl.querySelectorAll('button[data-accordion-btn]').forEach(btn => {
      btn.addEventListener('click', () => {
        const name = btn.dataset.accordionBtn;
        const card = tablesListEl.querySelector(`[data-table-card="${CSS.escape(name)}"]`);
        const node = card?.closest('.tree-node');
        const expanded = card?.classList.toggle('expanded');
        if (node) node.setAttribute('aria-expanded', expanded ? 'true' : 'false');
      });
    });

    tablesListEl.querySelectorAll('input[data-table-rows]').forEach(inp => {
      inp.addEventListener('input', () => {
        const val = inp.value.trim();
        if (val) state.tableRowCounts[inp.dataset.tableRows] = Number(val);
        else delete state.tableRowCounts[inp.dataset.tableRows];
      });
    });

    tablesListEl.querySelectorAll('input[data-col-default]').forEach(inp => {
      inp.addEventListener('input', () => {
        const val = inp.value.trim();
        if (val !== '') state.columnDefaults[inp.dataset.colDefault] = val;
        else delete state.columnDefaults[inp.dataset.colDefault];
      });
    });

    const updateRangeBound = (key, bound, val) => {
      const trimmed = val.trim();
      if (!state.columnRanges[key]) state.columnRanges[key] = {};
      if (trimmed !== '') state.columnRanges[key][bound] = trimmed;
      else delete state.columnRanges[key][bound];
      if (!state.columnRanges[key].min && !state.columnRanges[key].max) {
        delete state.columnRanges[key];
      }
    };

    tablesListEl.querySelectorAll('input[data-col-range-min]').forEach(inp => {
      inp.addEventListener('input', () => updateRangeBound(inp.dataset.colRangeMin, 'min', inp.value));
    });
    tablesListEl.querySelectorAll('input[data-col-range-max]').forEach(inp => {
      inp.addEventListener('input', () => updateRangeBound(inp.dataset.colRangeMax, 'max', inp.value));
    });

    tablesListEl.querySelectorAll('input[data-col-length]').forEach(inp => {
      inp.addEventListener('input', () => {
        const val = inp.value.trim();
        if (val && Number(val) > 0) state.columnLengths[inp.dataset.colLength] = Number(val);
        else delete state.columnLengths[inp.dataset.colLength];
      });
    });

    tablesListEl.querySelectorAll('input[data-table-include]').forEach(chk => {
      chk.addEventListener('change', () => {
        const name = chk.dataset.tableInclude;
        const card = tablesListEl.querySelector(`[data-table-card="${CSS.escape(name)}"]`);
        const rowInp = tablesListEl.querySelector(`input[data-table-rows="${CSS.escape(name)}"]`);
        const badge = tablesListEl.querySelector(`[data-excluded-badge="${CSS.escape(name)}"]`);
        if (chk.checked) {
          state.excludedTables.delete(name);
          card?.classList.remove('excluded');
          badge?.classList.add('hidden');
          if (rowInp) rowInp.disabled = false;
        } else {
          state.excludedTables.add(name);
          card?.classList.add('excluded');
          badge?.classList.remove('hidden');
          if (rowInp) rowInp.disabled = true;
        }
        updateTableSelectionSummary();
      });
    });

    schemaInspector.classList.remove('hidden');
    updateTableSelectionSummary();
  }

  treeMasterCheckbox.addEventListener('change', () => {
    const shouldInclude = treeMasterCheckbox.checked;
    tablesListEl.querySelectorAll('input[data-table-include]').forEach(chk => {
      // Only toggle visible (filtered) tables if filter is active, otherwise all
      const node = chk.closest('.tree-node');
      if (node && node.classList.contains('hidden')) return;
      if (chk.checked !== shouldInclude) {
        chk.checked = shouldInclude;
        chk.dispatchEvent(new Event('change'));
      }
    });
  });

  tableFilterInput.addEventListener('input', () => {
    const q = tableFilterInput.value.trim().toLowerCase();
    tablesListEl.querySelectorAll('.tree-node').forEach(node => {
      const match = !q || node.dataset.treeNode.includes(q);
      node.classList.toggle('hidden', !match);
    });
  });

  expandAllTablesBtn.addEventListener('click', () => {
    tablesListEl.querySelectorAll('.table-card').forEach(card => {
      card.classList.add('expanded');
      card.closest('.tree-node')?.setAttribute('aria-expanded', 'true');
    });
  });

  collapseAllTablesBtn.addEventListener('click', () => {
    tablesListEl.querySelectorAll('.table-card').forEach(card => {
      card.classList.remove('expanded');
      card.closest('.tree-node')?.setAttribute('aria-expanded', 'false');
    });
  });

  applyDefaultRowsBtn.addEventListener('click', () => {
    const defaultRows = Math.max(1, Math.min(state.appConfig.maxRowsPerTable, Number(optRowsInput.value) || state.appConfig.defaultRowsPerTable));
    state.tableRowCounts = {};
    tablesListEl.querySelectorAll('input[data-table-rows]').forEach(inp => {
      inp.value = String(defaultRows);
    });
  });

  async function handleParseSchema({ autoAdvance = true } = {}) {
    clearAlert();
    const schema = schemaTextarea.value.trim();
    if (!schema) {
      showAlert('Please paste or upload a SQL DDL or JSON schema first.');
      return;
    }

    parseSchemaBtn.disabled = true;
    parseSchemaBtn.textContent = 'Parsing...';
    try {
      const res = await fetch('/api/parse-schema', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ schema })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to parse schema.');

      renderSchemaInspector(data.tables, data.insertionOrder);
      renderRelationships(data.relationships);
      showAlert(`Parsed ${data.tables.length} table(s) successfully.`, 'success');
      if (autoAdvance) switchStep('configure');
    } catch (err) {
      showAlert(err.message, 'error');
    } finally {
      parseSchemaBtn.disabled = false;
      parseSchemaBtn.textContent = 'Parse Schema & Continue →';
    }
  }

  async function handleParseConnection() {
    clearAlert();
    const connectionContent = connTextarea.value.trim();
    if (!connectionContent) {
      showAlert('Please paste or upload a connection string file first.');
      return;
    }

    parseConnBtn.disabled = true;
    parseConnBtn.textContent = 'Connecting...';
    try {
      const res = await fetch('/api/parse-connection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ connectionContent })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to introspect database.');

      state.activeConnection = data.connection;
      renderSchemaInspector(data.tables, data.insertionOrder);
      renderRelationships(data.relationships);
      updateDirectDbLoadButtons();
      showAlert(
        `Connected to ${data.connection.dialect.toUpperCase()} (${data.connection.source}) and introspected ${data.tables.length} table(s).`,
        'success'
      );
      switchStep('configure');
    } catch (err) {
      showAlert(err.message, 'error');
    } finally {
      parseConnBtn.disabled = false;
      parseConnBtn.textContent = 'Connect & Continue →';
    }
  }

  function renderPreviewTable(tableName) {
    if (!state.lastResult || !state.lastResult.previewData[tableName]) {
      previewTableWrap.innerHTML = '';
      return;
    }
    const rows = state.lastResult.previewData[tableName];
    if (rows.length === 0) {
      previewTableWrap.innerHTML = '<p style="padding:12px;">No rows generated.</p>';
      return;
    }
    const cols = Object.keys(rows[0]);
    const head = cols.map(c => `<th>${escapeHtml(c)}</th>`).join('');
    const body = rows
      .map(r => {
        const cells = cols
          .map(c => {
            const v = r[c];
            if (v === null || v === undefined) return '<td class="null-cell">NULL</td>';
            return `<td>${escapeHtml(v)}</td>`;
          })
          .join('');
        return `<tr>${cells}</tr>`;
      })
      .join('');

    previewTableWrap.innerHTML = `<table class="data-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
  }

  function renderRelationships(relData) {
    if (!relData || !relData.items || relData.items.length === 0) {
      relationshipsSection.classList.add('hidden');
      return;
    }

    const s = relData.summary;
    if (s.errorCount > 0) {
      relSummaryBadge.className = 'live-badge err';
      relSummaryBadge.textContent = `${s.totalRelationships} Rel(s) · ${s.errorCount} Error(s)`;
    } else if (s.warningCount > 0) {
      relSummaryBadge.className = 'live-badge warn';
      relSummaryBadge.textContent = `${s.totalRelationships} Rel(s) · ${s.warningCount} Warning(s)`;
    } else {
      relSummaryBadge.className = 'live-badge ok';
      relSummaryBadge.textContent = `${s.explicitCount} Explicit FK(s)${s.inferredCount ? ` · ${s.inferredCount} Inferred` : ''} · All Valid`;
    }

    relationshipsList.innerHTML = relData.items
      .map(rel => {
        const expr = `${rel.childTable}(${rel.childColumns.join(', ')}) -> ${rel.parentTable}(${rel.parentColumns.join(', ')})`;
        const srcTag = rel.source === 'explicit'
          ? '<span class="tag tag-fk">EXPLICIT FK</span>'
          : '<span class="tag tag-uq">INFERRED</span>';
        const cardTag = `<span class="tag">${escapeHtml(rel.cardinality)}</span>`;
        const statusTag = `<span class="tag rel-status-${rel.status}">${rel.status.toUpperCase()}</span>`;
        const noteHtml = rel.issues && rel.issues.length > 0
          ? `<p class="rel-note">${escapeHtml(rel.issues.join(' | '))}</p>`
          : '';
        return `
          <div class="rel-row">
            <div class="rel-row-top">
              <span class="rel-expr">${escapeHtml(expr)}</span>
              <div class="rel-badges">${srcTag}${cardTag}${statusTag}</div>
            </div>
            ${noteHtml}
          </div>
        `;
      })
      .join('');

    relationshipsSection.classList.remove('hidden');
  }

  function renderCompatibility(compat, sqliteValidation) {
    const order = ['sqlite', 'mysql', 'sqlserver', 'oracle'];
    compatGrid.innerHTML = order
      .map(key => {
        const eng = compat[key];
        const statusLabel = eng.status === 'compatible' ? 'Compatible' : 'Check Note';
        const notesHtml = eng.notes.map(n => `<li>${escapeHtml(n)}</li>`).join('');
        return `
          <div class="compat-card">
            <div class="compat-card-top">
              <span class="compat-engine">${escapeHtml(eng.name)}</span>
              <span class="compat-status ${eng.status}">${statusLabel}</span>
            </div>
            <ul class="compat-notes">${notesHtml}</ul>
          </div>
        `;
      })
      .join('');

    if (sqliteValidation.verified === true) {
      sqliteLiveBadge.className = 'live-badge ok';
      sqliteLiveBadge.textContent = `Live SQLite Verified (${sqliteValidation.executedStatements} INSERTs passed)`;
    } else if (sqliteValidation.verified === null) {
      sqliteLiveBadge.className = 'live-badge warn';
      sqliteLiveBadge.textContent = 'SQLite Live Check Skipped (ANSI-92 Date Mode)';
    } else {
      sqliteLiveBadge.className = 'live-badge err';
      sqliteLiveBadge.textContent = `SQLite Check Error: ${sqliteValidation.error}`;
    }

    compatSection.classList.remove('hidden');
  }

  function getActiveSqlContent() {
    if (!state.lastResult) return '';
    if (state.activeScope === '__ALL__') {
      return state.lastResult.sql;
    }
    return (state.lastResult.tableSql && state.lastResult.tableSql[state.activeScope]) || '';
  }

  function renderActiveScopeOutput() {
    if (!state.lastResult) return;
    const data = state.lastResult;
    const scope = state.activeScope;
    const rowSummary = data.stats.tableRowSummary || {};
    const activeSql = getActiveSqlContent();

    // Update export button labels to reflect All Tables vs Individual Table
    if (scope === '__ALL__') {
      scopeCaption.textContent = `Showing: All ${data.stats.tableCount} tables (${data.stats.totalRows.toLocaleString()} total rows)`;
      downloadSqlBtn.textContent = 'Download All (.sql)';
      downloadCsvBtn.textContent = 'Download All (.csv)';
      downloadJsonBtn.textContent = 'Download All (.json)';
      previewTableControls.classList.remove('hidden');
      if (previewTableSelect.value) {
        renderPreviewTable(previewTableSelect.value);
      }
    } else {
      const tRows = rowSummary[scope] || (data.previewData[scope] ? data.previewData[scope].length : 0);
      scopeCaption.textContent = `Showing: Table "${scope}" (${tRows.toLocaleString()} rows)`;
      downloadSqlBtn.textContent = `Download ${scope}.sql`;
      downloadCsvBtn.textContent = `Download ${scope}.csv`;
      downloadJsonBtn.textContent = `Download ${scope}.json`;
      previewTableControls.classList.add('hidden');
      renderPreviewTable(scope);
    }

    // Avoid freezing the DOM when rendering 50,000+ SQL lines; keep full SQL for Copy & Download
    const MAX_DISPLAY_LINES = state.appConfig.maxDisplaySqlLines || 350;
    const allLines = activeSql.split('\n');
    if (allLines.length > MAX_DISPLAY_LINES) {
      const truncatedSql =
        allLines.slice(0, MAX_DISPLAY_LINES).join('\n') +
        `\n\n-- ... ${(allLines.length - MAX_DISPLAY_LINES).toLocaleString()} more lines omitted from browser preview ...\n-- Use "Copy SQL" or "${downloadSqlBtn.textContent}" above for the complete script.`;
      sqlCodeEl.innerHTML = highlightSql(truncatedSql);
    } else {
      sqlCodeEl.innerHTML = highlightSql(activeSql);
    }
  }

  function collectGenerationOptions() {
    const dateMin = document.getElementById('opt-date-min').value.trim();
    const dateMax = document.getElementById('opt-date-max').value.trim();
    return {
      rowsPerTable: Number(document.getElementById('opt-rows').value) || 10,
      tableRowCounts: state.tableRowCounts,
      excludedTables: Array.from(state.excludedTables),
      columnDefaults: state.columnDefaults,
      columnRanges: state.columnRanges,
      columnLengths: state.columnLengths,
      dateRange: (dateMin || dateMax) ? { min: dateMin || null, max: dateMax || null } : null,
      useSchemaDefaults: document.getElementById('opt-schema-defaults').checked,
      seed: Number(document.getElementById('opt-seed').value) || 42,
      nullProbability: (Number(document.getElementById('opt-null-prob').value) || 0) / 100,
      dateLiteralMode: document.getElementById('opt-date-mode').value,
      identifierStyle: document.getElementById('opt-ident-style').value,
      includeComments: document.getElementById('opt-comments').checked,
      includeDeleteHeader: document.getElementById('opt-delete').checked,
      includeCommit: document.getElementById('opt-commit').checked,
      enforceInferredRelationships: document.getElementById('opt-inferred-fk').checked
    };
  }

  function buildPresetPayload() {
    return {
      version: 1,
      savedAt: new Date().toISOString(),
      schema: schemaTextarea.value,
      options: collectGenerationOptions()
    };
  }

  function savePresetToLocalStorage() {
    try {
      localStorage.setItem(PRESET_STORAGE_KEY, JSON.stringify(buildPresetPayload()));
    } catch {
      // Ignore storage quota errors
    }
  }

  async function applyPreset(preset) {
    if (!preset || typeof preset !== 'object') return;
    if (typeof preset.schema === 'string' && preset.schema.trim()) {
      schemaTextarea.value = preset.schema;
      await handleParseSchema({ autoAdvance: false });
    }

    const opts = preset.options || {};
    if (opts.rowsPerTable) optRowsInput.value = String(opts.rowsPerTable);
    if (opts.seed !== undefined) document.getElementById('opt-seed').value = String(opts.seed);
    if (opts.nullProbability !== undefined) {
      document.getElementById('opt-null-prob').value = String(Math.round(Number(opts.nullProbability) * 100));
    }
    if (opts.dateLiteralMode) document.getElementById('opt-date-mode').value = opts.dateLiteralMode;
    if (opts.identifierStyle) document.getElementById('opt-ident-style').value = opts.identifierStyle;
    if (opts.dateRange) {
      document.getElementById('opt-date-min').value = opts.dateRange.min || '';
      document.getElementById('opt-date-max').value = opts.dateRange.max || '';
    }
    if (opts.includeComments !== undefined) document.getElementById('opt-comments').checked = Boolean(opts.includeComments);
    if (opts.includeDeleteHeader !== undefined) document.getElementById('opt-delete').checked = Boolean(opts.includeDeleteHeader);
    if (opts.includeCommit !== undefined) document.getElementById('opt-commit').checked = Boolean(opts.includeCommit);
    if (opts.enforceInferredRelationships !== undefined) {
      document.getElementById('opt-inferred-fk').checked = Boolean(opts.enforceInferredRelationships);
    }
    if (opts.useSchemaDefaults !== undefined) {
      document.getElementById('opt-schema-defaults').checked = Boolean(opts.useSchemaDefaults);
    }

    // Apply excluded tables
    const excludedSet = new Set((opts.excludedTables || []).map(String));
    tablesListEl.querySelectorAll('input[data-table-include]').forEach(chk => {
      const shouldInclude = !excludedSet.has(chk.dataset.tableInclude);
      if (chk.checked !== shouldInclude) {
        chk.checked = shouldInclude;
        chk.dispatchEvent(new Event('change'));
      }
    });

    // Apply per-table row counts
    if (opts.tableRowCounts) {
      state.tableRowCounts = { ...opts.tableRowCounts };
      tablesListEl.querySelectorAll('input[data-table-rows]').forEach(inp => {
        const v = opts.tableRowCounts[inp.dataset.tableRows];
        if (v !== undefined) inp.value = String(v);
      });
    }

    // Apply per-column defaults, ranges, and lengths
    if (opts.columnDefaults) {
      state.columnDefaults = { ...opts.columnDefaults };
      tablesListEl.querySelectorAll('input[data-col-default]').forEach(inp => {
        const v = opts.columnDefaults[inp.dataset.colDefault];
        if (v !== undefined) inp.value = String(v);
      });
    }
    if (opts.columnRanges) {
      state.columnRanges = JSON.parse(JSON.stringify(opts.columnRanges));
      tablesListEl.querySelectorAll('input[data-col-range-min]').forEach(inp => {
        const r = opts.columnRanges[inp.dataset.colRangeMin];
        if (r && r.min !== undefined) inp.value = String(r.min);
      });
      tablesListEl.querySelectorAll('input[data-col-range-max]').forEach(inp => {
        const r = opts.columnRanges[inp.dataset.colRangeMax];
        if (r && r.max !== undefined) inp.value = String(r.max);
      });
    }
    if (opts.columnLengths) {
      state.columnLengths = { ...opts.columnLengths };
      tablesListEl.querySelectorAll('input[data-col-length]').forEach(inp => {
        const v = opts.columnLengths[inp.dataset.colLength];
        if (v !== undefined) inp.value = String(v);
      });
    }
  }

  async function handleGenerate() {
    if (state.tables.length === 0) return;

    generateBtn.disabled = true;
    generateBtn.textContent = 'Generating...';
    try {
      const options = collectGenerationOptions();
      savePresetToLocalStorage();

      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tables: state.tables, options })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Generation failed.');

      state.lastResult = data;
      state.activeScope = '__ALL__';

      const summaryStr = `${data.stats.totalRows.toLocaleString()} rows across ${data.stats.tableCount} tables`;
      genSummary.textContent = summaryStr;
      previewSummaryText.textContent = summaryStr;
      previewReadyBadge.textContent = `${data.stats.tableCount} tables`;
      previewReadyBadge.classList.remove('hidden');

      renderRelationships(data.relationships);
      renderCompatibility(data.compatibility, data.sqliteValidation);

      // Populate Scope selector (All Tables + Individual Tables) and Preview Table selector
      const tableNames = Object.keys(data.previewData);
      const rowSummary = data.stats.tableRowSummary || {};

      scopeTableSelect.innerHTML =
        `<option value="__ALL__">All Tables (${data.stats.tableCount} tables · ${data.stats.totalRows.toLocaleString()} rows)</option>` +
        tableNames
          .map(name => {
            const total = rowSummary[name] || data.previewData[name].length;
            return `<option value="${escapeHtml(name)}">${escapeHtml(name)} (${total.toLocaleString()} rows)</option>`;
          })
          .join('');
      scopeTableSelect.value = '__ALL__';

      previewTableSelect.innerHTML = tableNames
        .map(name => {
          const shown = data.previewData[name].length;
          const total = rowSummary[name] || shown;
          const label = total > shown
            ? `${name} (showing ${shown} of ${total.toLocaleString()} rows)`
            : `${name} (${total.toLocaleString()} rows)`;
          return `<option value="${escapeHtml(name)}">${escapeHtml(label)}</option>`;
        })
        .join('');

      emptyOutput.classList.add('hidden');
      previewWorkspace.classList.remove('hidden');
      setStepCompleted('options', true);
      setStepCompleted('preview', true);
      renderActiveScopeOutput();
      switchStep('preview');
    } catch (err) {
      showAlert(err.message, 'error');
    } finally {
      generateBtn.disabled = false;
      generateBtn.textContent = 'Generate ANSI SQL & Preview →';
    }
  }

  scopeTableSelect.addEventListener('change', () => {
    state.activeScope = scopeTableSelect.value;
    renderActiveScopeOutput();
  });

  previewTableSelect.addEventListener('change', () => {
    renderPreviewTable(previewTableSelect.value);
  });

  copySqlBtn.addEventListener('click', async () => {
    if (!state.lastResult) return;
    await navigator.clipboard.writeText(getActiveSqlContent());
    const orig = copySqlBtn.textContent;
    copySqlBtn.textContent = 'Copied!';
    setTimeout(() => { copySqlBtn.textContent = orig; }, 1400);
  });

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async function streamServerDownload(endpoint, filename) {
    if (state.tables.length === 0) return;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tables: state.tables,
        targetTable: state.activeScope,
        options: collectGenerationOptions()
      })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Download failed.');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  downloadSqlBtn.addEventListener('click', async () => {
    if (!state.lastResult) return;
    const filename = state.activeScope === '__ALL__'
      ? 'dummy_data_all_tables.sql'
      : `dummy_data_${state.activeScope}.sql`;
    const orig = downloadSqlBtn.textContent;
    downloadSqlBtn.disabled = true;
    downloadSqlBtn.textContent = 'Streaming...';
    try {
      await streamServerDownload('/api/download-sql', filename);
    } finally {
      downloadSqlBtn.disabled = false;
      downloadSqlBtn.textContent = orig;
    }
  });

  downloadCsvBtn.addEventListener('click', async () => {
    if (!state.lastResult) return;
    const filename = state.activeScope === '__ALL__'
      ? 'dummy_data_all_tables.csv'
      : `dummy_data_${state.activeScope}.csv`;
    const orig = downloadCsvBtn.textContent;
    downloadCsvBtn.disabled = true;
    downloadCsvBtn.textContent = 'Streaming...';
    try {
      await streamServerDownload('/api/download-csv', filename);
    } finally {
      downloadCsvBtn.disabled = false;
      downloadCsvBtn.textContent = orig;
    }
  });

  savePresetBtn.addEventListener('click', () => {
    const payload = buildPresetPayload();
    savePresetToLocalStorage();
    downloadFile(
      'ansi_sql_generator_preset.json',
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8'
    );
    showAlert('Setup preset saved to file and browser storage.', 'success');
  });

  loadPresetBtn.addEventListener('click', () => importPresetInput.click());

  importPresetInput.addEventListener('change', e => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(reader.result);
        await applyPreset(parsed);
        showAlert(`Loaded preset "${file.name}" successfully.`, 'success');
      } catch (err) {
        showAlert(`Invalid preset file: ${err.message}`, 'error');
      }
    };
    reader.readAsText(file);
    importPresetInput.value = '';
  });

  downloadJsonBtn.addEventListener('click', () => {
    if (!state.lastResult) return;
    if (state.activeScope === '__ALL__') {
      downloadFile(
        'dummy_data_all_tables.json',
        JSON.stringify(state.lastResult.previewData, null, 2),
        'application/json;charset=utf-8'
      );
    } else {
      downloadFile(
        `dummy_data_${state.activeScope}.json`,
        JSON.stringify(state.lastResult.previewData[state.activeScope] || [], null, 2),
        'application/json;charset=utf-8'
      );
    }
  });

  async function handleMoveDataToDatabase() {
    const connectionContent = connTextarea.value.trim();
    if (!connectionContent || state.tables.length === 0) return;

    const options = collectGenerationOptions();
    const activeCount = state.tables.length - state.excludedTables.size;
    const targetDesc = state.activeConnection
      ? `${state.activeConnection.dialect.toUpperCase()} (${state.activeConnection.source})`
      : 'the connected database';
    const warnDelete = options.includeDeleteHeader
      ? '\n\nWARNING: "DELETE cleanup header" is enabled — existing rows in selected tables will be deleted first!'
      : '';

    const confirmed = window.confirm(
      `Move generated dummy data directly into ${targetDesc} for ${activeCount} selected table(s)?${warnDelete}`
    );
    if (!confirmed) return;

    clearDbLoadAlert();
    loadDbBtn.disabled = true;
    previewLoadDbBtn.disabled = true;
    const orig1 = loadDbBtn.textContent;
    const orig2 = previewLoadDbBtn.textContent;
    loadDbBtn.textContent = 'Moving Data...';
    previewLoadDbBtn.textContent = 'Moving...';

    try {
      const res = await fetch('/api/load-database', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          connectionContent,
          tables: state.tables,
          options
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to move data to database.');

      showDbLoadAlert(
        `Success! Inserted ${data.totalRows.toLocaleString()} row(s) across ${data.tableCount} table(s) into ${data.dialect.toUpperCase()} (${data.source}) in ${data.elapsedMs} ms.`,
        'success'
      );
    } catch (err) {
      showDbLoadAlert(err.message, 'error');
    } finally {
      loadDbBtn.textContent = orig1;
      previewLoadDbBtn.textContent = orig2;
      updateDirectDbLoadButtons();
    }
  }

  loadDbBtn.addEventListener('click', handleMoveDataToDatabase);
  previewLoadDbBtn.addEventListener('click', handleMoveDataToDatabase);

  aiEnrichBtn.addEventListener('click', async () => {
    if (state.tables.length === 0) return;
    aiEnrichBtn.disabled = true;
    const orig = aiEnrichBtn.textContent;
    aiEnrichBtn.textContent = 'Enriching via Gemini...';
    try {
      const res = await fetch('/api/ai/enrich-columns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tables: state.tables })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gemini enrichment failed.');
      showAiAlert(data.message, 'success');
    } catch (err) {
      showAiAlert(err.message, 'error');
    } finally {
      aiEnrichBtn.textContent = orig;
      updateAiControlsState();
    }
  });

  aiRulesBtn.addEventListener('click', async () => {
    const prompt = aiRulesInput.value.trim();
    if (!prompt || state.tables.length === 0) {
      showAiAlert('Enter a plain-English rule first (e.g. "Set Age 20-65, IsActive true").', 'error');
      return;
    }
    aiRulesBtn.disabled = true;
    const orig = aiRulesBtn.textContent;
    aiRulesBtn.textContent = 'Applying...';
    try {
      const res = await fetch('/api/ai/rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, tables: state.tables })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to parse AI rules.');

      // Merge returned rules into current preset controls without re-parsing schema
      await applyPreset({ options: data.rules });
      showAiAlert(data.message, 'success');
    } catch (err) {
      showAiAlert(err.message, 'error');
    } finally {
      aiRulesBtn.textContent = orig;
      updateAiControlsState();
    }
  });

  // ==================== TABULAR FIELD BUILDER ====================
  const BUILDER_DATA_TYPES = [
    { value: 'VARCHAR', label: 'VARCHAR', hasSize: true, defaultSize: '100', placeholder: 'e.g. 100' },
    { value: 'CHAR', label: 'CHAR', hasSize: true, defaultSize: '10', placeholder: 'e.g. 10' },
    { value: 'TEXT', label: 'TEXT', hasSize: false },
    { value: 'INTEGER', label: 'INTEGER', hasSize: false },
    { value: 'BIGINT', label: 'BIGINT', hasSize: false },
    { value: 'SMALLINT', label: 'SMALLINT', hasSize: false },
    { value: 'DECIMAL', label: 'DECIMAL', hasSize: true, defaultSize: '10,2', placeholder: 'e.g. 10,2' },
    { value: 'FLOAT', label: 'FLOAT', hasSize: false },
    { value: 'BOOLEAN', label: 'BOOLEAN', hasSize: false },
    { value: 'DATE', label: 'DATE', hasSize: false },
    { value: 'TIMESTAMP', label: 'TIMESTAMP', hasSize: false },
    { value: 'TIME', label: 'TIME', hasSize: false },
    { value: 'UUID', label: 'UUID', hasSize: false },
    { value: 'JSON', label: 'JSON', hasSize: false },
    { value: 'CUSTOM', label: 'Custom...', hasSize: true, defaultSize: '', placeholder: 'e.g. NVARCHAR(50)' }
  ];

  function getBuilderTypeMeta(dataType) {
    return BUILDER_DATA_TYPES.find(t => t.value === dataType) || BUILDER_DATA_TYPES[0];
  }

  function createEmptyBuilderField() {
    return {
      name: '',
      dataType: 'VARCHAR',
      size: '100',
      isPrimaryKey: false,
      notNull: false,
      isUnique: false,
      defaultValue: ''
    };
  }

  function formatBuilderFieldType(field) {
    if (field.dataType === 'CUSTOM') {
      return (field.size || '').trim() || 'VARCHAR(100)';
    }
    const meta = getBuilderTypeMeta(field.dataType);
    if (meta.hasSize) {
      const sz = (field.size || '').trim() || meta.defaultSize;
      return sz ? `${field.dataType}(${sz})` : field.dataType;
    }
    return field.dataType;
  }

  function formatBuilderDefaultForDdl(rawDefault) {
    const trimmed = String(rawDefault || '').trim();
    if (!trimmed) return '';
    if (
      (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
      /^-?\d+(?:\.\d+)?$/.test(trimmed) ||
      /^(?:NULL|TRUE|FALSE)$/i.test(trimmed) ||
      /^(?:CURRENT_TIMESTAMP|CURRENT_DATE|CURRENT_TIME|GETDATE|NOW|SYSDATE)(?:\s*\(\s*\))?$/i.test(trimmed)
    ) {
      return `DEFAULT ${trimmed}`;
    }
    return `DEFAULT '${trimmed.replace(/'/g, "''")}'`;
  }

  function parseRawTypeToBuilder(rawType) {
    const cleaned = String(rawType || 'VARCHAR(100)').trim();
    const match = cleaned.match(/^([A-Za-z0-9_]+)\s*(?:\(([^)]+)\))?$/);
    if (match) {
      const base = match[1].toUpperCase();
      const params = match[2] ? match[2].trim() : '';
      const aliasMap = { INT: 'INTEGER', BOOL: 'BOOLEAN', NUMERIC: 'DECIMAL', DOUBLE: 'FLOAT', REAL: 'FLOAT', DATETIME: 'TIMESTAMP', DATETIME2: 'TIMESTAMP', VARCHAR2: 'VARCHAR', NVARCHAR: 'VARCHAR', NVARCHAR2: 'VARCHAR' };
      const normalizedBase = aliasMap[base] || base;
      const meta = BUILDER_DATA_TYPES.find(t => t.value === normalizedBase && t.value !== 'CUSTOM');
      if (meta) {
        return {
          dataType: meta.value,
          size: meta.hasSize ? (params || meta.defaultSize) : ''
        };
      }
    }
    return { dataType: 'CUSTOM', size: cleaned };
  }

  function buildDdlFromBuilderTables(builderTables) {
    const errors = [];
    const seenTables = new Set();
    const statements = [];

    for (let tIdx = 0; tIdx < builderTables.length; tIdx++) {
      const tbl = builderTables[tIdx];
      const tableName = String(tbl.name || '').trim();
      if (!tableName) {
        errors.push(`Table #${tIdx + 1} is missing a table name.`);
        continue;
      }
      if (!/^[A-Za-z_][A-Za-z0-9_$]*$/.test(tableName)) {
        errors.push(`Invalid table name "${tableName}". Use letters, numbers, and underscores starting with a letter or underscore.`);
        continue;
      }
      const lowerTbl = tableName.toLowerCase();
      if (seenTables.has(lowerTbl)) {
        errors.push(`Duplicate table name "${tableName}".`);
        continue;
      }
      seenTables.add(lowerTbl);

      const nonEmptyFields = (tbl.fields || []).filter(f => String(f.name || '').trim() !== '');
      if (nonEmptyFields.length === 0) {
        errors.push(`Table "${tableName}" must have at least one field.`);
        continue;
      }

      const seenCols = new Set();
      const pkCols = nonEmptyFields.filter(f => f.isPrimaryKey).map(f => f.name.trim());
      const colLines = [];

      for (const f of nonEmptyFields) {
        const colName = f.name.trim();
        if (!/^[A-Za-z_][A-Za-z0-9_$]*$/.test(colName)) {
          errors.push(`Invalid field name "${colName}" in table "${tableName}".`);
          continue;
        }
        const lowerCol = colName.toLowerCase();
        if (seenCols.has(lowerCol)) {
          errors.push(`Duplicate field name "${colName}" in table "${tableName}".`);
          continue;
        }
        seenCols.add(lowerCol);

        if (f.dataType === 'CUSTOM' && !String(f.size || '').trim()) {
          errors.push(`Field "${colName}" in table "${tableName}" uses Custom data type — please specify the SQL type in Size / Precision.`);
          continue;
        }

        const sqlType = formatBuilderFieldType(f);
        const parts = [`  ${colName}`, sqlType];
        if (f.isPrimaryKey && pkCols.length === 1) {
          parts.push('PRIMARY KEY');
        } else {
          if (f.notNull) parts.push('NOT NULL');
          if (f.isUnique) parts.push('UNIQUE');
        }
        const defClause = formatBuilderDefaultForDdl(f.defaultValue);
        if (defClause) parts.push(defClause);

        colLines.push(parts.join(' '));
      }

      if (pkCols.length > 1) {
        colLines.push(`  PRIMARY KEY (${pkCols.join(', ')})`);
      }

      statements.push(`CREATE TABLE ${tableName} (\n${colLines.join(',\n')}\n);`);
    }

    return { ddl: statements.join('\n\n'), errors };
  }

  function renderBuilderTableTabs() {
    builderTableTabs.innerHTML = state.builderTables
      .map((tbl, idx) => {
        const activeCls = idx === state.activeBuilderTableIdx ? 'active' : '';
        const count = tbl.fields.filter(f => f.name.trim() !== '').length;
        const label = tbl.name.trim() || `table_${idx + 1}`;
        return `<button type="button" class="builder-table-pill ${activeCls}" data-builder-tab="${idx}" role="tab" aria-selected="${idx === state.activeBuilderTableIdx ? 'true' : 'false'}"><span>${escapeHtml(label)}</span><span class="pill-count">${count}</span></button>`;
      })
      .join('');

    builderTableTabs.querySelectorAll('button[data-builder-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.activeBuilderTableIdx = Number(btn.dataset.builderTab);
        renderTabularBuilder();
      });
    });
  }

  function renderTabularBuilder(focusFieldIdx = null) {
    if (state.builderTables.length === 0) {
      state.builderTables.push({ name: 'custom_table', fields: [createEmptyBuilderField()] });
      state.activeBuilderTableIdx = 0;
    }
    if (state.activeBuilderTableIdx >= state.builderTables.length) {
      state.activeBuilderTableIdx = state.builderTables.length - 1;
    }

    const activeTable = state.builderTables[state.activeBuilderTableIdx];
    renderBuilderTableTabs();

    builderTableNameInput.value = activeTable.name;
    builderDeleteTableBtn.disabled = state.builderTables.length <= 1;
    builderImportBtn.disabled = state.tables.length === 0;

    builderFieldsTbody.innerHTML = activeTable.fields
      .map((field, idx) => {
        const meta = getBuilderTypeMeta(field.dataType);
        const typeOptions = BUILDER_DATA_TYPES.map(
          t => `<option value="${t.value}"${t.value === field.dataType ? ' selected' : ''}>${escapeHtml(t.label)}</option>`
        ).join('');
        const sizeDisabled = !meta.hasSize ? 'disabled' : '';
        const sizePlaceholder = meta.hasSize ? (meta.placeholder || '') : '—';
        const notNullChecked = field.isPrimaryKey || field.notNull ? 'checked' : '';
        const uniqueChecked = field.isPrimaryKey || field.isUnique ? 'checked' : '';
        const pkLock = field.isPrimaryKey ? 'disabled' : '';
        const disableRemove = activeTable.fields.length <= 1 ? 'disabled' : '';

        return `
          <tr data-field-idx="${idx}">
            <td class="col-idx">${idx + 1}</td>
            <td><input type="text" class="builder-input" data-bf="name" value="${escapeHtml(field.name)}" placeholder="e.g. field_name" spellcheck="false" /></td>
            <td><select class="builder-select" data-bf="dataType">${typeOptions}</select></td>
            <td><input type="text" class="builder-input" data-bf="size" value="${escapeHtml(meta.hasSize ? field.size : '')}" placeholder="${escapeHtml(sizePlaceholder)}" ${sizeDisabled} spellcheck="false" /></td>
            <td class="col-center"><input type="checkbox" data-bf="isPrimaryKey" ${field.isPrimaryKey ? 'checked' : ''} aria-label="Primary Key" /></td>
            <td class="col-center"><input type="checkbox" data-bf="notNull" ${notNullChecked} ${pkLock} aria-label="Not Null" /></td>
            <td class="col-center"><input type="checkbox" data-bf="isUnique" ${uniqueChecked} ${pkLock} aria-label="Unique" /></td>
            <td><input type="text" class="builder-input" data-bf="defaultValue" value="${escapeHtml(field.defaultValue)}" placeholder="Optional" spellcheck="false" /></td>
            <td class="col-act"><button type="button" class="builder-remove-btn" data-bf-remove="${idx}" title="Remove field" aria-label="Remove field" ${disableRemove}>&times;</button></td>
          </tr>
        `;
      })
      .join('');

    builderFieldsTbody.querySelectorAll('tr[data-field-idx]').forEach(row => {
      const idx = Number(row.dataset.fieldIdx);
      const field = activeTable.fields[idx];

      row.querySelector('[data-bf="name"]').addEventListener('input', e => {
        field.name = e.target.value;
        renderBuilderTableTabs();
      });

      row.querySelector('[data-bf="dataType"]').addEventListener('change', e => {
        const newType = e.target.value;
        const meta = getBuilderTypeMeta(newType);
        field.dataType = newType;
        field.size = meta.hasSize ? (meta.defaultSize || '') : '';
        renderTabularBuilder();
      });

      row.querySelector('[data-bf="size"]').addEventListener('input', e => {
        field.size = e.target.value;
      });

      row.querySelector('[data-bf="isPrimaryKey"]').addEventListener('change', e => {
        field.isPrimaryKey = e.target.checked;
        if (field.isPrimaryKey) {
          field.notNull = true;
          field.isUnique = true;
        }
        renderTabularBuilder();
      });

      row.querySelector('[data-bf="notNull"]').addEventListener('change', e => {
        field.notNull = e.target.checked;
      });

      row.querySelector('[data-bf="isUnique"]').addEventListener('change', e => {
        field.isUnique = e.target.checked;
      });

      row.querySelector('[data-bf="defaultValue"]').addEventListener('input', e => {
        field.defaultValue = e.target.value;
      });

      row.querySelectorAll('input[type="text"]').forEach(inp => {
        inp.addEventListener('keydown', e => {
          if (e.key === 'Enter') {
            e.preventDefault();
            if (idx === activeTable.fields.length - 1) {
              activeTable.fields.push(createEmptyBuilderField());
              renderTabularBuilder(activeTable.fields.length - 1);
            } else {
              const nextNameInput = builderFieldsTbody.querySelector(`tr[data-field-idx="${idx + 1}"] [data-bf="name"]`);
              nextNameInput?.focus();
            }
          }
        });
      });

      row.querySelector('[data-bf-remove]').addEventListener('click', () => {
        if (activeTable.fields.length <= 1) return;
        activeTable.fields.splice(idx, 1);
        renderTabularBuilder();
      });
    });

    if (focusFieldIdx !== null) {
      const targetInput = builderFieldsTbody.querySelector(`tr[data-field-idx="${focusFieldIdx}"] [data-bf="name"]`);
      targetInput?.focus();
    }
  }

  builderTableNameInput.addEventListener('input', () => {
    const activeTable = state.builderTables[state.activeBuilderTableIdx];
    if (!activeTable) return;
    activeTable.name = builderTableNameInput.value;
    renderBuilderTableTabs();
  });

  builderAddTableBtn.addEventListener('click', () => {
    let nextNum = state.builderTables.length + 1;
    let candidate = `table_${nextNum}`;
    while (state.builderTables.some(t => t.name.toLowerCase() === candidate)) {
      nextNum++;
      candidate = `table_${nextNum}`;
    }
    state.builderTables.push({
      name: candidate,
      fields: [
        { name: 'id', dataType: 'INTEGER', size: '', isPrimaryKey: true, notNull: true, isUnique: true, defaultValue: '' },
        createEmptyBuilderField()
      ]
    });
    state.activeBuilderTableIdx = state.builderTables.length - 1;
    clearAlert();
    renderTabularBuilder(1);
  });

  builderDeleteTableBtn.addEventListener('click', () => {
    if (state.builderTables.length <= 1) return;
    state.builderTables.splice(state.activeBuilderTableIdx, 1);
    state.activeBuilderTableIdx = Math.max(0, state.activeBuilderTableIdx - 1);
    clearAlert();
    renderTabularBuilder();
  });

  builderAddFieldBtn.addEventListener('click', () => {
    const activeTable = state.builderTables[state.activeBuilderTableIdx];
    if (!activeTable) return;
    activeTable.fields.push(createEmptyBuilderField());
    renderTabularBuilder(activeTable.fields.length - 1);
  });

  clearTabularBtn.addEventListener('click', () => {
    const activeTable = state.builderTables[state.activeBuilderTableIdx];
    if (!activeTable) return;
    activeTable.fields = [createEmptyBuilderField()];
    clearAlert();
    renderTabularBuilder(0);
  });

  builderImportBtn.addEventListener('click', () => {
    if (state.tables.length === 0) return;
    state.builderTables = state.tables.map(t => ({
      name: t.name,
      fields: t.columns.map(c => {
        const parsedType = parseRawTypeToBuilder(c.rawType);
        const defVal = c.defaultValue && !c.defaultValue.isNull
          ? (c.defaultValue.raw || String(c.defaultValue.value))
          : '';
        return {
          name: c.name,
          dataType: parsedType.dataType,
          size: parsedType.size,
          isPrimaryKey: Boolean(c.isPrimaryKey),
          notNull: !c.nullable,
          isUnique: Boolean(c.isUnique),
          defaultValue: defVal
        };
      })
    }));
    state.activeBuilderTableIdx = 0;
    clearAlert();
    renderTabularBuilder();
    showAlert(`Imported ${state.builderTables.length} table(s) into the Tabular Field Builder.`, 'success');
  });

  async function handleParseTabular() {
    clearAlert();
    const { ddl, errors } = buildDdlFromBuilderTables(state.builderTables);
    if (errors.length > 0) {
      showAlert(errors[0], 'error');
      return;
    }

    parseTabularBtn.disabled = true;
    const origText = parseTabularBtn.textContent;
    parseTabularBtn.textContent = 'Applying...';
    try {
      const res = await fetch('/api/parse-schema', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ schema: ddl })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to parse tabular schema.');

      schemaTextarea.value = ddl;
      schemaFileName.textContent = 'Source: Tabular Field Builder';
      renderSchemaInspector(data.tables, data.insertionOrder);
      renderRelationships(data.relationships);
      showAlert(`Configured ${data.tables.length} table(s) from Tabular Field Builder.`, 'success');
      switchStep('configure');
    } catch (err) {
      showAlert(err.message, 'error');
    } finally {
      parseTabularBtn.disabled = false;
      parseTabularBtn.textContent = origText;
    }
  }

  parseTabularBtn.addEventListener('click', handleParseTabular);
  renderTabularBuilder();

  // ==================== EXCEL TEMPLATE DOWNLOAD & UPLOAD ====================
  let pendingExcelFile = null;

  function setSelectedExcelFile(file) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.xlsx')) {
      showAlert('Please select a valid .xlsx Excel file.', 'error');
      return;
    }
    pendingExcelFile = file;
    excelFileName.textContent = `Ready: ${file.name} (${(file.size / 1024).toFixed(1)} KB)`;
    parseExcelBtn.disabled = false;
    clearAlert();
  }

  excelBrowseBtn.addEventListener('click', () => excelFileInput.click());
  excelFileInput.addEventListener('change', e => setSelectedExcelFile(e.target.files?.[0]));

  excelDropzone.addEventListener('dragover', e => {
    e.preventDefault();
    excelDropzone.classList.add('drag-over');
  });
  excelDropzone.addEventListener('dragleave', () => excelDropzone.classList.remove('drag-over'));
  excelDropzone.addEventListener('drop', e => {
    e.preventDefault();
    excelDropzone.classList.remove('drag-over');
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      setSelectedExcelFile(e.dataTransfer.files[0]);
    }
  });

  clearExcelBtn.addEventListener('click', () => {
    pendingExcelFile = null;
    excelFileInput.value = '';
    excelFileName.textContent = '';
    parseExcelBtn.disabled = true;
    clearAlert();
  });

  downloadExcelTemplateBtn.addEventListener('click', async () => {
    clearAlert();
    const orig = downloadExcelTemplateBtn.textContent;
    downloadExcelTemplateBtn.disabled = true;
    downloadExcelTemplateBtn.textContent = 'Preparing Template...';
    try {
      const res = await fetch('/api/excel-template');
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to download Excel template.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'schema_template.xlsx';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showAlert('Downloaded schema_template.xlsx. Fill in the Schema sheet and upload it below.', 'success');
    } catch (err) {
      showAlert(err.message, 'error');
    } finally {
      downloadExcelTemplateBtn.disabled = false;
      downloadExcelTemplateBtn.textContent = orig;
    }
  });

  function readFileAsBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        const base64 = result.includes(',') ? result.split(',').pop() : result;
        resolve(base64);
      };
      reader.onerror = () => reject(new Error('Failed to read the selected Excel file.'));
      reader.readAsDataURL(file);
    });
  }

  async function handleParseExcel() {
    clearAlert();
    if (!pendingExcelFile) {
      showAlert('Please select or drop a .xlsx schema template file first.', 'error');
      return;
    }

    parseExcelBtn.disabled = true;
    const orig = parseExcelBtn.textContent;
    parseExcelBtn.textContent = 'Uploading & Parsing...';
    try {
      const fileBase64 = await readFileAsBase64(pendingExcelFile);
      const res = await fetch('/api/parse-excel-schema', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: pendingExcelFile.name,
          fileBase64
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to parse Excel schema.');

      schemaTextarea.value = data.ddl || '';
      schemaFileName.textContent = `Source: Excel (${pendingExcelFile.name})`;
      renderSchemaInspector(data.tables, data.insertionOrder);
      renderRelationships(data.relationships);
      showAlert(
        `Parsed ${data.tables.length} table(s) and ${data.rowCount} field(s) from "${pendingExcelFile.name}" (sheet: ${data.sheetName}).`,
        'success'
      );
      switchStep('configure');
    } catch (err) {
      showAlert(err.message, 'error');
    } finally {
      parseExcelBtn.disabled = !pendingExcelFile;
      parseExcelBtn.textContent = orig;
    }
  }

  parseExcelBtn.addEventListener('click', handleParseExcel);

  parseSchemaBtn.addEventListener('click', () => handleParseSchema({ autoAdvance: true }));
  parseConnBtn.addEventListener('click', handleParseConnection);
  generateBtn.addEventListener('click', handleGenerate);

  // User Guide modal
  const openGuideBtn = document.getElementById('open-guide-btn');
  const userGuideModal = document.getElementById('user-guide-modal');
  const closeGuideBtn = document.getElementById('close-guide-btn');
  const closeGuideFooterBtn = document.getElementById('close-guide-footer-btn');

  function openUserGuide() {
    if (!userGuideModal) return;
    userGuideModal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    if (closeGuideBtn) closeGuideBtn.focus();
  }

  function closeUserGuide() {
    if (!userGuideModal) return;
    userGuideModal.classList.add('hidden');
    document.body.style.overflow = '';
    if (openGuideBtn) openGuideBtn.focus();
  }

  if (openGuideBtn) openGuideBtn.addEventListener('click', openUserGuide);
  if (closeGuideBtn) closeGuideBtn.addEventListener('click', closeUserGuide);
  if (closeGuideFooterBtn) closeGuideFooterBtn.addEventListener('click', closeUserGuide);
  if (userGuideModal) {
    userGuideModal.addEventListener('click', (e) => {
      if (e.target === userGuideModal) closeUserGuide();
    });
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && userGuideModal && !userGuideModal.classList.contains('hidden')) {
      closeUserGuide();
    }
  });

  loadAppConfig()
    .then(loadSamples)
    .then(async () => {
      try {
        const saved = localStorage.getItem(PRESET_STORAGE_KEY);
        if (saved) {
          await applyPreset(JSON.parse(saved));
        }
      } catch {
        // Ignore corrupt saved state
      }
    });
})();
