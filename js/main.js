const DataCleanerApp = (function() {
    let state = {
        fileName: '',
        selectedColumn: null,
        selectedRows: new Set(),
        currentChartType: 'missing',
        isSelecting: false,
        selectStart: null,
        selectEnd: null,
        selectionMode: false
    };

    function init() {
        bindEvents();
        ChartRenderer.initChart('mainChart');
    }

    function bindEvents() {
        const fileInput = document.getElementById('fileInput');
        const importArea = document.getElementById('importArea');
        const undoBtn = document.getElementById('undoBtn');
        const redoBtn = document.getElementById('redoBtn');
        const exportBtn = document.getElementById('exportBtn');
        const removeDuplicatesBtn = document.getElementById('removeDuplicatesBtn');
        const fillMissingBtn = document.getElementById('fillMissingBtn');
        const removeMissingBtn = document.getElementById('removeMissingBtn');
        const convertTypeBtn = document.getElementById('convertTypeBtn');
        const filterBtn = document.getElementById('filterBtn');
        const chartTabs = document.getElementById('chartTabs');

        importArea.addEventListener('click', () => fileInput.click());
        importArea.addEventListener('dragover', handleDragOver);
        importArea.addEventListener('dragleave', handleDragLeave);
        importArea.addEventListener('drop', handleDrop);
        fileInput.addEventListener('change', handleFileSelect);

        undoBtn.addEventListener('click', handleUndo);
        redoBtn.addEventListener('click', handleRedo);
        exportBtn.addEventListener('click', handleExport);

        removeDuplicatesBtn.addEventListener('click', handleRemoveDuplicates);
        fillMissingBtn.addEventListener('click', handleFillMissing);
        removeMissingBtn.addEventListener('click', handleRemoveMissing);
        convertTypeBtn.addEventListener('click', handleConvertType);
        filterBtn.addEventListener('click', toggleSelectionMode);

        chartTabs.addEventListener('click', handleChartTabClick);

        document.querySelectorAll('[data-close="true"]').forEach(el => {
            el.addEventListener('click', hideModal);
        });

        document.addEventListener('keydown', handleKeydown);
    }

    function handleDragOver(e) {
        e.preventDefault();
        e.stopPropagation();
        document.getElementById('importArea').classList.add('drag-over');
    }

    function handleDragLeave(e) {
        e.preventDefault();
        e.stopPropagation();
        document.getElementById('importArea').classList.remove('drag-over');
    }

    function handleDrop(e) {
        e.preventDefault();
        e.stopPropagation();
        document.getElementById('importArea').classList.remove('drag-over');
        
        const files = e.dataTransfer.files;
        if (files.length > 0) {
            loadFile(files[0]);
        }
    }

    function handleFileSelect(e) {
        if (e.target.files.length > 0) {
            loadFile(e.target.files[0]);
        }
    }

    function loadFile(file) {
        showLoading();
        
        DataParser.parseFile(file)
            .then(data => {
                state.fileName = data.fileName;
                const columnTypes = DataParser.detectColumnTypes(data.rows, data.columns);
                
                OperationStack.init(data.columns, data.rows, columnTypes);
                
                state.selectedColumn = data.columns[0] || null;
                
                renderAll();
                enableTools();
                hideLoading();
                
                showToast(`成功导入 ${data.rows.length} 行数据`, 'success');
            })
            .catch(error => {
                hideLoading();
                showToast(error.message, 'error');
            });
    }

    function renderAll() {
        const data = OperationStack.getData();
        renderTable(data);
        renderColumnSelector(data);
        renderStats(data);
        renderCurrentChart(data);
        updateUndoRedoButtons();
    }

    function renderTable(data) {
        const container = document.getElementById('tableContainer');
        const { columns, rows } = data;
        
        if (rows.length === 0) {
            container.innerHTML = `
                <div class="empty-state">
                    <div class="empty-icon">📭</div>
                    <p>暂无数据</p>
                </div>
            `;
            return;
        }

        const columnAnalysis = Statistics.analyzeAllColumns(rows, columns, data.columnTypes);

        let html = '<table class="data-table">';
        
        html += '<thead><tr>';
        html += '<th class="row-index">#</th>';
        columns.forEach(col => {
            const analysis = columnAnalysis[col];
            const missingClass = analysis.missingRatio > 0.2 ? 'col-high-missing' : 
                                analysis.missingRatio > 0 ? 'col-missing' : '';
            html += `<th class="${missingClass}" data-column="${col}">
                <div class="col-header">
                    <span class="col-name">${escapeHtml(col)}</span>
                    <span class="col-type type-badge type-${analysis.type}">${ChartRenderer.getTypeName(analysis.type)}</span>
                </div>
                <div class="col-missing-bar">
                    <div class="col-missing-fill" style="width: ${analysis.missingRatio * 100}%"></div>
                </div>
            </th>`;
        });
        html += '</tr></thead>';
        
        html += '<tbody>';
        const displayRows = rows.slice(0, 100);
        displayRows.forEach((row, idx) => {
            const isSelected = state.selectedRows.has(idx);
            html += `<tr class="${isSelected ? 'selected' : ''}" data-row-index="${idx}">`;
            html += `<td class="row-index">${idx + 1}</td>`;
            columns.forEach(col => {
                const value = row[col];
                const isEmpty = Statistics.isEmpty(value);
                html += `<td class="${isEmpty ? 'cell-empty' : ''}" data-column="${col}">${
                    isEmpty ? '<span class="empty-marker">(空)</span>' : escapeHtml(String(value))
                }</td>`;
            });
            html += '</tr>';
        });
        html += '</tbody></table>';
        
        if (rows.length > 100) {
            html += `<div class="table-footer">显示前 100 行，共 ${rows.length} 行</div>`;
        }
        
        container.innerHTML = html;
        
        bindTableEvents();
    }

    function bindTableEvents() {
        const table = document.querySelector('.data-table');
        if (!table) return;
        
        const tbody = table.querySelector('tbody');
        
        tbody.addEventListener('mousedown', function(e) {
            if (!state.selectionMode) return;
            
            const rowEl = e.target.closest('tr');
            if (!rowEl) return;
            
            state.isSelecting = true;
            state.selectStart = parseInt(rowEl.dataset.rowIndex);
            state.selectEnd = state.selectStart;
            
            if (!e.shiftKey && !e.ctrlKey) {
                state.selectedRows.clear();
            }
            
            updateSelection();
        });
        
        tbody.addEventListener('mousemove', function(e) {
            if (!state.isSelecting) return;
            
            const rowEl = e.target.closest('tr');
            if (!rowEl) return;
            
            state.selectEnd = parseInt(rowEl.dataset.rowIndex);
            updateSelection();
        });
        
        document.addEventListener('mouseup', function() {
            state.isSelecting = false;
        });

        table.querySelectorAll('th[data-column]').forEach(th => {
            th.addEventListener('click', function() {
                const col = this.dataset.column;
                state.selectedColumn = col;
                renderColumnSelector(OperationStack.getData());
                renderCurrentChart(OperationStack.getData());
            });
        });
    }

    function updateSelection() {
        if (state.selectStart === null || state.selectEnd === null) return;
        
        const min = Math.min(state.selectStart, state.selectEnd);
        const max = Math.max(state.selectStart, state.selectEnd);
        
        for (let i = min; i <= max; i++) {
            state.selectedRows.add(i);
        }
        
        const rows = document.querySelectorAll('.data-table tbody tr');
        rows.forEach(row => {
            const idx = parseInt(row.dataset.rowIndex);
            if (state.selectedRows.has(idx)) {
                row.classList.add('selected');
            } else {
                row.classList.remove('selected');
            }
        });
    }

    function renderColumnSelector(data) {
        const selector = document.getElementById('columnSelector');
        const { columns, rows } = data;
        
        if (columns.length === 0) {
            selector.innerHTML = '<p class="empty-hint">导入数据后选择列查看分析</p>';
            return;
        }

        const columnAnalysis = Statistics.analyzeAllColumns(rows, columns, data.columnTypes);
        
        let html = '';
        columns.forEach(col => {
            const analysis = columnAnalysis[col];
            const isSelected = state.selectedColumn === col;
            
            html += `
                <div class="column-item ${isSelected ? 'active' : ''}" data-column="${col}">
                    <div class="column-item-header">
                        <span class="type-badge type-${analysis.type}">${ChartRenderer.getTypeName(analysis.type)}</span>
                        <span class="column-name">${escapeHtml(col)}</span>
                    </div>
                    <div class="column-item-stats">
                        <span>缺失: ${analysis.missing}</span>
                        <span>唯一: ${analysis.unique}</span>
                    </div>
                    <div class="column-item-bar">
                        <div class="bar-fill bar-missing" style="width: ${analysis.missingRatio * 100}%"></div>
                    </div>
                </div>
            `;
        });
        
        selector.innerHTML = html;
        
        selector.querySelectorAll('.column-item').forEach(item => {
            item.addEventListener('click', function() {
                state.selectedColumn = this.dataset.column;
                renderColumnSelector(data);
                renderCurrentChart(data);
            });
        });
    }

    function renderStats(data) {
        const statsEl = document.getElementById('dataStats');
        const { columns, rows } = data;
        
        const duplicateIndices = Statistics.findDuplicateRows(rows, columns);
        const missingCount = rows.filter(row => 
            columns.some(col => Statistics.isEmpty(row[col]))
        ).length;
        
        statsEl.innerHTML = `
            <span class="stat-item">${rows.length} 行</span>
            <span class="stat-item">${columns.length} 列</span>
            <span class="stat-item stat-warning">${duplicateIndices.length} 重复</span>
            <span class="stat-item stat-info">${missingCount} 行有缺失</span>
        `;
    }

    function renderCurrentChart(data) {
        const { columns, rows } = data;
        
        switch (state.currentChartType) {
            case 'missing':
                const missingData = Statistics.getMissingSummary(rows, columns);
                ChartRenderer.renderMissingChart(columns, missingData);
                document.getElementById('chartTitle').textContent = '📊 各列缺失值比例';
                break;
            case 'distribution':
                if (state.selectedColumn) {
                    const colAnalysis = Statistics.analyzeColumn(
                        rows, state.selectedColumn, data.columnTypes[state.selectedColumn]
                    );
                    ChartRenderer.renderDistributionChart(colAnalysis);
                    document.getElementById('chartTitle').textContent = `📊 ${state.selectedColumn} - 分布`;
                    
                    const columnStatsHtml = ChartRenderer.renderColumnStats(colAnalysis);
                    const existingStats = document.querySelector('.chart-stats-panel');
                    if (existingStats) existingStats.remove();
                    
                    const chartPanel = document.querySelector('.chart-panel');
                    const statsDiv = document.createElement('div');
                    statsDiv.className = 'chart-stats-panel';
                    statsDiv.innerHTML = columnStatsHtml;
                    chartPanel.appendChild(statsDiv);
                }
                break;
            case 'outlier':
                if (state.selectedColumn) {
                    const colAnalysis = Statistics.analyzeColumn(
                        rows, state.selectedColumn, data.columnTypes[state.selectedColumn]
                    );
                    ChartRenderer.renderOutlierChart(colAnalysis);
                    document.getElementById('chartTitle').textContent = `📊 ${state.selectedColumn} - 异常值`;
                }
                break;
        }
    }

    function handleChartTabClick(e) {
        const tab = e.target.closest('.chart-tab');
        if (!tab) return;
        
        document.querySelectorAll('.chart-tab').forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        state.currentChartType = tab.dataset.type;
        
        renderCurrentChart(OperationStack.getData());
    }

    function handleUndo() {
        const result = OperationStack.undo();
        if (result.success) {
            state.selectedRows.clear();
            renderAll();
            showToast(`已撤销: ${result.name}`, 'info');
        }
    }

    function handleRedo() {
        const result = OperationStack.redo();
        if (result.success) {
            state.selectedRows.clear();
            renderAll();
            showToast(`已重做: ${result.name}`, 'info');
        }
    }

    function handleRemoveDuplicates() {
        const result = OperationStack.removeDuplicates();
        state.selectedRows.clear();
        renderAll();
        showToast(`删除了 ${result.removed} 条重复行`, 'success');
    }

    function handleFillMissing() {
        const data = OperationStack.getData();
        const { columns } = data;
        
        showModal('批量填充缺失值', `
            <div class="form-group">
                <label for="fillColumn">选择列</label>
                <select id="fillColumn" class="form-input">
                    ${columns.map(col => `<option value="${col}">${escapeHtml(col)}</option>`).join('')}
                </select>
            </div>
            <div class="form-group">
                <label>填充方式</label>
                <div class="fill-options">
                    <label class="fill-option">
                        <input type="radio" name="fillType" value="value" checked>
                        <span>自定义值</span>
                    </label>
                    <label class="fill-option">
                        <input type="radio" name="fillType" value="mean">
                        <span>均值（数字列）</span>
                    </label>
                    <label class="fill-option">
                        <input type="radio" name="fillType" value="median">
                        <span>中位数（数字列）</span>
                    </label>
                    <label class="fill-option">
                        <input type="radio" name="fillType" value="mode">
                        <span>众数</span>
                    </label>
                    <label class="fill-option">
                        <input type="radio" name="fillType" value="forward">
                        <span>前向填充</span>
                    </label>
                    <label class="fill-option">
                        <input type="radio" name="fillType" value="backward">
                        <span>后向填充</span>
                    </label>
                </div>
            </div>
            <div class="form-group" id="fillValueGroup">
                <label for="fillValue">填充值</label>
                <input type="text" id="fillValue" class="form-input" placeholder="请输入填充值">
            </div>
        `, function() {
            const column = document.getElementById('fillColumn').value;
            const fillType = document.querySelector('input[name="fillType"]:checked').value;
            const fillValue = document.getElementById('fillValue').value;
            
            const result = OperationStack.fillMissing(column, fillType, fillValue);
            state.selectedRows.clear();
            renderAll();
            showToast(`填充了 ${result.filled} 个缺失值`, 'success');
            hideModal();
        });

        document.querySelectorAll('input[name="fillType"]').forEach(radio => {
            radio.addEventListener('change', function() {
                const valueGroup = document.getElementById('fillValueGroup');
                valueGroup.style.display = this.value === 'value' ? 'block' : 'none';
            });
        });
    }

    function handleRemoveMissing() {
        const data = OperationStack.getData();
        const { columns } = data;
        
        showModal('删除缺失行', `
            <div class="form-group">
                <label>删除方式</label>
                <div class="fill-options">
                    <label class="fill-option">
                        <input type="radio" name="removeType" value="all" checked>
                        <span>删除所有有缺失的行</span>
                    </label>
                    <label class="fill-option">
                        <input type="radio" name="removeType" value="column">
                        <span>删除指定列有缺失的行</span>
                    </label>
                </div>
            </div>
            <div class="form-group" id="removeColumnGroup" style="display:none;">
                <label for="removeColumn">选择列</label>
                <select id="removeColumn" class="form-input">
                    ${columns.map(col => `<option value="${col}">${escapeHtml(col)}</option>`).join('')}
                </select>
            </div>
        `, function() {
            const removeType = document.querySelector('input[name="removeType"]:checked').value;
            let result;
            
            if (removeType === 'all') {
                result = OperationStack.removeAllMissing();
            } else {
                const column = document.getElementById('removeColumn').value;
                result = OperationStack.removeMissing(column);
            }
            
            state.selectedRows.clear();
            renderAll();
            showToast(`删除了 ${result.removed} 行`, 'success');
            hideModal();
        });

        document.querySelectorAll('input[name="removeType"]').forEach(radio => {
            radio.addEventListener('change', function() {
                const columnGroup = document.getElementById('removeColumnGroup');
                columnGroup.style.display = this.value === 'column' ? 'block' : 'none';
            });
        });
    }

    function handleConvertType() {
        const data = OperationStack.getData();
        const { columns, columnTypes } = data;
        
        showModal('转换数据类型', `
            <div class="form-group">
                <label for="convertColumn">选择列</label>
                <select id="convertColumn" class="form-input">
                    ${columns.map(col => `
                        <option value="${col}">${escapeHtml(col)} (${ChartRenderer.getTypeName(columnTypes[col])})</option>
                    `).join('')}
                </select>
            </div>
            <div class="form-group">
                <label>目标类型</label>
                <div class="fill-options">
                    <label class="fill-option">
                        <input type="radio" name="targetType" value="string" checked>
                        <span>文本</span>
                    </label>
                    <label class="fill-option">
                        <input type="radio" name="targetType" value="number">
                        <span>数字</span>
                    </label>
                    <label class="fill-option">
                        <input type="radio" name="targetType" value="date">
                        <span>日期</span>
                    </label>
                    <label class="fill-option">
                        <input type="radio" name="targetType" value="boolean">
                        <span>布尔</span>
                    </label>
                </div>
            </div>
            <div class="form-warning">
                ⚠️ 转换失败的值将变为空值
            </div>
        `, function() {
            const column = document.getElementById('convertColumn').value;
            const targetType = document.querySelector('input[name="targetType"]:checked').value;
            
            const result = OperationStack.convertType(column, targetType);
            state.selectedRows.clear();
            renderAll();
            showToast(`转换了 ${result.converted} 个值`, 'success');
            hideModal();
        });
    }

    function toggleSelectionMode() {
        state.selectionMode = !state.selectionMode;
        
        const btn = document.getElementById('filterBtn');
        const container = document.getElementById('tableContainer');
        
        if (state.selectionMode) {
            btn.classList.add('active');
            container.classList.add('selection-mode');
            btn.innerHTML = '<span class="tool-icon">✅</span><span>应用过滤</span>';
            showToast('进入框选模式，拖动鼠标选择要保留的行', 'info');
        } else {
            if (state.selectedRows.size > 0) {
                const result = OperationStack.filterBySelection(state.selectedRows);
                state.selectedRows.clear();
                renderAll();
                showToast(`保留了 ${result.kept} 行，删除了 ${result.removed} 行`, 'success');
            }
            
            btn.classList.remove('active');
            container.classList.remove('selection-mode');
            btn.innerHTML = '<span class="tool-icon">🔍</span><span>框选过滤</span>';
        }
    }

    function handleExport() {
        const data = OperationStack.getData();
        
        DataExporter.showExportModal(function(format, fileName) {
            if (format === 'csv') {
                DataExporter.exportCSV(data.columns, data.rows, fileName || state.fileName);
            } else {
                DataExporter.exportExcel(data.columns, data.rows, fileName || state.fileName);
            }
            showToast('导出成功', 'success');
        });
    }

    function handleKeydown(e) {
        if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
            e.preventDefault();
            if (e.shiftKey) {
                handleRedo();
            } else {
                handleUndo();
            }
        }
        if ((e.ctrlKey || e.metaKey) && e.key === 'y') {
            e.preventDefault();
            handleRedo();
        }
        if (e.key === 'Escape' && state.selectionMode) {
            state.selectionMode = false;
            state.selectedRows.clear();
            const btn = document.getElementById('filterBtn');
            const container = document.getElementById('tableContainer');
            btn.classList.remove('active');
            container.classList.remove('selection-mode');
            btn.innerHTML = '<span class="tool-icon">🔍</span><span>框选过滤</span>';
            renderAll();
        }
    }

    function updateUndoRedoButtons() {
        document.getElementById('undoBtn').disabled = !OperationStack.canUndo();
        document.getElementById('redoBtn').disabled = !OperationStack.canRedo();
    }

    function enableTools() {
        document.querySelectorAll('.tool-btn').forEach(btn => btn.disabled = false);
        document.getElementById('exportBtn').disabled = false;
    }

    function showModal(title, bodyHtml, onConfirm) {
        const modal = document.getElementById('modal');
        const modalTitle = document.getElementById('modalTitle');
        const modalBody = document.getElementById('modalBody');
        const confirmBtn = document.getElementById('modalConfirm');
        
        modalTitle.textContent = title;
        modalBody.innerHTML = bodyHtml;
        confirmBtn.textContent = '确认';
        confirmBtn.onclick = onConfirm;
        
        modal.hidden = false;
    }

    function hideModal() {
        document.getElementById('modal').hidden = true;
    }

    function showLoading() {
        const importArea = document.getElementById('importArea');
        importArea.classList.add('loading');
    }

    function hideLoading() {
        const importArea = document.getElementById('importArea');
        importArea.classList.remove('loading');
    }

    function showToast(message, type = 'info') {
        const toast = document.createElement('div');
        toast.className = `toast toast-${type}`;
        toast.textContent = message;
        document.body.appendChild(toast);
        
        setTimeout(() => toast.classList.add('show'), 10);
        setTimeout(() => {
            toast.classList.remove('show');
            setTimeout(() => toast.remove(), 300);
        }, 3000);
    }

    function escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    return {
        init
    };
})();

function waitForLibraries() {
    if (typeof Chart !== 'undefined' && typeof Papa !== 'undefined' && typeof XLSX !== 'undefined') {
        DataCleanerApp.init();
    } else {
        setTimeout(waitForLibraries, 100);
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', waitForLibraries);
} else {
    waitForLibraries();
}
