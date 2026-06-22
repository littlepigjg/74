const DataExporter = (function() {
    function exportCSV(columns, rows, fileName) {
        const csvContent = [
            columns.join(','),
            ...rows.map(row => 
                columns.map(col => {
                    let value = row[col];
                    if (value === null || value === undefined) value = '';
                    value = String(value);
                    if (value.includes(',') || value.includes('"') || value.includes('\n')) {
                        value = '"' + value.replace(/"/g, '""') + '"';
                    }
                    return value;
                }).join(',')
            )
        ].join('\n');

        const BOM = '\uFEFF';
        const blob = new Blob([BOM + csvContent], { type: 'text/csv;charset=utf-8;' });
        downloadBlob(blob, cleanFileName(fileName) + '.csv');
    }

    function exportExcel(columns, rows, fileName) {
        const worksheetData = [
            columns,
            ...rows.map(row => columns.map(col => row[col] !== undefined ? row[col] : ''))
        ];
        
        const worksheet = XLSX.utils.aoa_to_sheet(worksheetData);
        
        const colWidths = columns.map(col => {
            const maxLen = Math.max(
                col.length,
                ...rows.map(r => String(r[col] || '').length)
            );
            return { wch: Math.min(maxLen + 2, 50) };
        });
        worksheet['!cols'] = colWidths;
        
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, '清洗后数据');
        
        const excelBuffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
        const blob = new Blob([excelBuffer], { 
            type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' 
        });
        
        downloadBlob(blob, cleanFileName(fileName) + '.xlsx');
    }

    function downloadBlob(blob, fileName) {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    }

    function cleanFileName(name) {
        if (!name) return 'cleaned_data';
        return name.replace(/\.[^/.]+$/, '').replace(/[<>:"/\\|?*]/g, '_') + '_cleaned';
    }

    function showExportModal(onExport) {
        const modal = document.getElementById('modal');
        const modalTitle = document.getElementById('modalTitle');
        const modalBody = document.getElementById('modalBody');
        const confirmBtn = document.getElementById('modalConfirm');
        
        modalTitle.textContent = '导出数据';
        modalBody.innerHTML = `
            <div class="export-options">
                <div class="form-group">
                    <label>导出格式</label>
                    <div class="format-options">
                        <label class="format-option">
                            <input type="radio" name="exportFormat" value="xlsx" checked>
                            <span>Excel (.xlsx)</span>
                        </label>
                        <label class="format-option">
                            <input type="radio" name="exportFormat" value="csv">
                            <span>CSV (.csv)</span>
                        </label>
                    </div>
                </div>
                <div class="form-group">
                    <label for="exportFileName">文件名</label>
                    <input type="text" id="exportFileName" class="form-input" placeholder="输入文件名">
                </div>
            </div>
        `;
        
        confirmBtn.textContent = '导出';
        confirmBtn.onclick = function() {
            const format = document.querySelector('input[name="exportFormat"]:checked').value;
            const fileName = document.getElementById('exportFileName').value || 'cleaned_data';
            onExport(format, fileName);
            hideModal();
        };
        
        showModal();
    }

    function showModal() {
        document.getElementById('modal').hidden = false;
    }

    function hideModal() {
        document.getElementById('modal').hidden = true;
    }

    return {
        exportCSV,
        exportExcel,
        showExportModal
    };
})();
