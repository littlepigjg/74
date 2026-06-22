const OperationStack = (function() {
    let undoStack = [];
    let redoStack = [];
    let currentData = null;

    function init(columns, rows, columnTypes) {
        currentData = {
            columns: [...columns],
            rows: rows.map(r => ({...r})),
            columnTypes: {...columnTypes}
        };
        undoStack = [];
        redoStack = [];
    }

    function getData() {
        return currentData;
    }

    function canUndo() {
        return undoStack.length > 0;
    }

    function canRedo() {
        return redoStack.length > 0;
    }

    function _pushState(operationName) {
        undoStack.push({
            data: {
                columns: [...currentData.columns],
                rows: currentData.rows.map(r => ({...r})),
                columnTypes: {...currentData.columnTypes}
            },
            name: operationName
        });
        redoStack = [];
    }

    function _popUndo() {
        if (undoStack.length === 0) return null;
        const state = undoStack.pop();
        redoStack.push({
            data: {
                columns: [...currentData.columns],
                rows: currentData.rows.map(r => ({...r})),
                columnTypes: {...currentData.columnTypes}
            },
            name: state.name
        });
        return state;
    }

    function _popRedo() {
        if (redoStack.length === 0) return null;
        const state = redoStack.pop();
        undoStack.push({
            data: {
                columns: [...currentData.columns],
                rows: currentData.rows.map(r => ({...r})),
                columnTypes: {...currentData.columnTypes}
            },
            name: state.name
        });
        return state;
    }

    function undo() {
        const state = _popUndo();
        if (state) {
            currentData = state.data;
            return { success: true, name: state.name };
        }
        return { success: false };
    }

    function redo() {
        const state = _popRedo();
        if (state) {
            currentData = state.data;
            return { success: true, name: state.name };
        }
        return { success: false };
    }

    function removeDuplicates() {
        _pushState('删除重复行');
        
        const seen = new Set();
        const newRows = [];
        
        currentData.rows.forEach(row => {
            const key = currentData.columns.map(col => String(row[col] || '')).join('|||');
            if (!seen.has(key)) {
                seen.add(key);
                newRows.push({...row});
            }
        });
        
        const removedCount = currentData.rows.length - newRows.length;
        currentData.rows = newRows;
        
        return { removed: removedCount, remaining: newRows.length };
    }

    function fillMissing(column, fillType, fillValue) {
        _pushState(`填充 ${column} 的缺失值`);
        
        const values = currentData.rows.map(r => r[column]);
        let replacement = fillValue;
        
        if (fillType === 'value') {
            replacement = fillValue;
        } else if (fillType === 'mean') {
            const nums = values.filter(v => !Statistics.isEmpty(v) && !isNaN(parseFloat(v)))
                              .map(v => parseFloat(v));
            if (nums.length > 0) {
                replacement = String(Statistics.round(
                    nums.reduce((a, b) => a + b, 0) / nums.length, 4
                ));
            }
        } else if (fillType === 'median') {
            const nums = values.filter(v => !Statistics.isEmpty(v) && !isNaN(parseFloat(v)))
                              .map(v => parseFloat(v))
                              .sort((a, b) => a - b);
            if (nums.length > 0) {
                const mid = Math.floor(nums.length / 2);
                replacement = String(nums.length % 2 === 0 ? (nums[mid - 1] + nums[mid]) / 2 : nums[mid]);
            }
        } else if (fillType === 'mode') {
            const counts = {};
            values.filter(v => !Statistics.isEmpty(v)).forEach(v => {
                const key = String(v);
                counts[key] = (counts[key] || 0) + 1;
            });
            let maxCount = 0;
            let mode = '';
            Object.entries(counts).forEach(([key, count]) => {
                if (count > maxCount) {
                    maxCount = count;
                    mode = key;
                }
            });
            replacement = mode;
        } else if (fillType === 'forward') {
            let lastValue = '';
            let filled = 0;
            currentData.rows.forEach(row => {
                if (Statistics.isEmpty(row[column])) {
                    row[column] = lastValue;
                    filled++;
                } else {
                    lastValue = row[column];
                }
            });
            return { filled };
        } else if (fillType === 'backward') {
            let nextValue = '';
            let filled = 0;
            for (let i = currentData.rows.length - 1; i >= 0; i--) {
                if (Statistics.isEmpty(currentData.rows[i][column])) {
                    currentData.rows[i][column] = nextValue;
                    filled++;
                } else {
                    nextValue = currentData.rows[i][column];
                }
            }
            return { filled };
        }
        
        let filled = 0;
        currentData.rows.forEach(row => {
            if (Statistics.isEmpty(row[column])) {
                row[column] = replacement || '';
                filled++;
            }
        });
        
        return { filled, replacement };
    }

    function removeMissing(column) {
        _pushState(`删除 ${column} 缺失的行`);
        
        const beforeCount = currentData.rows.length;
        currentData.rows = currentData.rows.filter(r => !Statistics.isEmpty(r[column]));
        const removedCount = beforeCount - currentData.rows.length;
        
        return { removed: removedCount };
    }

    function removeAllMissing() {
        _pushState('删除所有缺失行');
        
        const beforeCount = currentData.rows.length;
        currentData.rows = currentData.rows.filter(row => {
            return currentData.columns.every(col => !Statistics.isEmpty(row[col]));
        });
        const removedCount = beforeCount - currentData.rows.length;
        
        return { removed: removedCount };
    }

    function convertType(column, targetType) {
        _pushState(`将 ${column} 转换为${ChartRenderer.getTypeName(targetType)}类型`);
        
        let converted = 0;
        currentData.rows.forEach(row => {
            if (!Statistics.isEmpty(row[column])) {
                const original = row[column];
                const newValue = DataParser.convertType(row[column], targetType);
                if (String(original) !== String(newValue)) {
                    converted++;
                }
                row[column] = newValue;
            }
        });
        
        currentData.columnTypes[column] = targetType;
        
        return { converted };
    }

    function filterBySelection(selectedRows) {
        _pushState('按选择过滤数据');
        
        const beforeCount = currentData.rows.length;
        const newRows = currentData.rows.filter((_, idx) => selectedRows.has(idx));
        currentData.rows = newRows;
        const removedCount = beforeCount - newRows.length;
        
        return { kept: newRows.length, removed: removedCount };
    }

    function deleteRows(rowIndices) {
        _pushState('删除选中行');
        
        const indicesSet = new Set(rowIndices);
        const beforeCount = currentData.rows.length;
        currentData.rows = currentData.rows.filter((_, idx) => !indicesSet.has(idx));
        const removedCount = beforeCount - currentData.rows.length;
        
        return { removed: removedCount };
    }

    function replaceValues(column, findValue, replaceValue, replaceAll) {
        _pushState(`替换 ${column} 中的值`);
        
        let replaced = 0;
        currentData.rows.forEach(row => {
            if (replaceAll) {
                if (row[column] && row[column].includes(findValue)) {
                    row[column] = row[column].split(findValue).join(replaceValue);
                    replaced++;
                }
            } else {
                if (row[column] === findValue) {
                    row[column] = replaceValue;
                    replaced++;
                }
            }
        });
        
        return { replaced };
    }

    function getUndoList() {
        return undoStack.map(s => s.name);
    }

    function getRedoList() {
        return redoStack.map(s => s.name);
    }

    return {
        init,
        getData,
        canUndo,
        canRedo,
        undo,
        redo,
        getUndoList,
        getRedoList,
        removeDuplicates,
        fillMissing,
        removeMissing,
        removeAllMissing,
        convertType,
        filterBySelection,
        deleteRows,
        replaceValues
    };
})();
