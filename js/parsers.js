const DataParser = (function() {
    function parseFile(file) {
        return new Promise((resolve, reject) => {
            const ext = file.name.split('.').pop().toLowerCase();
            if (ext === 'csv') {
                parseCSV(file).then(resolve).catch(reject);
            } else if (ext === 'xlsx' || ext === 'xls') {
                parseExcel(file).then(resolve).catch(reject);
            } else {
                reject(new Error('不支持的文件格式，请上传 CSV 或 Excel 文件'));
            }
        });
    }

    function parseCSV(file) {
        return new Promise((resolve, reject) => {
            Papa.parse(file, {
                header: true,
                skipEmptyLines: true,
                complete: function(results) {
                    if (results.errors.length > 0 && results.data.length === 0) {
                        reject(new Error('CSV 解析失败: ' + results.errors[0].message));
                        return;
                    }
                    const columns = results.meta.fields || [];
                    const rows = results.data.map(row => {
                        const newRow = {};
                        columns.forEach(col => {
                            newRow[col] = row[col] !== undefined ? row[col] : '';
                        });
                        return newRow;
                    });
                    resolve({ columns, rows, fileName: file.name });
                },
                error: function(error) {
                    reject(new Error('CSV 解析失败: ' + error.message));
                }
            });
        });
    }

    function parseExcel(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = function(e) {
                try {
                    const data = new Uint8Array(e.target.result);
                    const workbook = XLSX.read(data, { type: 'array' });
                    const firstSheetName = workbook.SheetNames[0];
                    const worksheet = workbook.Sheets[firstSheetName];
                    const jsonData = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });
                    
                    if (jsonData.length === 0) {
                        reject(new Error('Excel 文件为空'));
                        return;
                    }
                    
                    const columns = jsonData[0].map(col => String(col || ''));
                    const rows = jsonData.slice(1).map(row => {
                        const newRow = {};
                        columns.forEach((col, idx) => {
                            newRow[col] = row[idx] !== undefined ? String(row[idx]) : '';
                        });
                        return newRow;
                    }).filter(row => {
                        return columns.some(col => row[col] && row[col].trim() !== '');
                    });
                    
                    resolve({ columns, rows, fileName: file.name });
                } catch (error) {
                    reject(new Error('Excel 解析失败: ' + error.message));
                }
            };
            reader.onerror = function() {
                reject(new Error('文件读取失败'));
            };
            reader.readAsArrayBuffer(file);
        });
    }

    function detectColumnTypes(rows, columns) {
        const types = {};
        columns.forEach(col => {
            types[col] = detectType(rows.map(r => r[col]));
        });
        return types;
    }

    function detectType(values) {
        const nonEmpty = values.filter(v => v !== null && v !== undefined && v !== '');
        if (nonEmpty.length === 0) return 'string';
        
        let numericCount = 0;
        let dateCount = 0;
        let booleanCount = 0;
        
        nonEmpty.forEach(v => {
            const str = String(v).trim();
            if (str === '') return;
            
            if (!isNaN(parseFloat(str)) && isFinite(str)) {
                numericCount++;
            } else if (!isNaN(Date.parse(str)) && /\d/.test(str)) {
                dateCount++;
            } else if (str.toLowerCase() === 'true' || str.toLowerCase() === 'false' || 
                       str === '是' || str === '否' || str === '1' || str === '0') {
                booleanCount++;
            }
        });
        
        const total = nonEmpty.length;
        if (numericCount / total > 0.8) return 'number';
        if (dateCount / total > 0.8) return 'date';
        if (booleanCount / total > 0.8) return 'boolean';
        return 'string';
    }

    function convertType(value, targetType) {
        if (value === null || value === undefined || value === '') {
            return '';
        }
        
        const str = String(value).trim();
        
        switch (targetType) {
            case 'number':
                const num = parseFloat(str);
                return isNaN(num) ? '' : num;
            case 'date':
                const date = new Date(str);
                return isNaN(date.getTime()) ? '' : date.toISOString().split('T')[0];
            case 'boolean':
                const lower = str.toLowerCase();
                if (lower === 'true' || lower === '是' || lower === '1') return 'true';
                if (lower === 'false' || lower === '否' || lower === '0') return 'false';
                return str;
            default:
                return str;
        }
    }

    return {
        parseFile,
        detectColumnTypes,
        detectType,
        convertType
    };
})();
