const Statistics = (function() {
    function analyzeColumn(rows, column, columnType) {
        const values = rows.map(r => r[column]);
        const nonEmptyValues = values.filter(v => !isEmpty(v));
        
        return {
            name: column,
            type: columnType || DataParser.detectType(values),
            total: values.length,
            missing: values.filter(v => isEmpty(v)).length,
            missingRatio: values.length > 0 ? values.filter(v => isEmpty(v)).length / values.length : 0,
            unique: new Set(nonEmptyValues.map(v => String(v))).size,
            stats: calculateStats(nonEmptyValues, columnType || DataParser.detectType(values)),
            distribution: getDistribution(nonEmptyValues, columnType || DataParser.detectType(values)),
            outliers: findOutliers(nonEmptyValues, columnType || DataParser.detectType(values))
        };
    }

    function analyzeAllColumns(rows, columns, columnTypes) {
        const result = {};
        columns.forEach(col => {
            result[col] = analyzeColumn(rows, col, columnTypes ? columnTypes[col] : null);
        });
        return result;
    }

    function isEmpty(value) {
        return value === null || value === undefined || value === '' || 
               (typeof value === 'string' && value.trim() === '');
    }

    function calculateStats(values, type) {
        if (values.length === 0) {
            return { min: null, max: null, mean: null, median: null, std: null };
        }

        if (type === 'number') {
            const nums = values.map(v => parseFloat(v)).filter(v => !isNaN(v)).sort((a, b) => a - b);
            if (nums.length === 0) {
                return { min: null, max: null, mean: null, median: null, std: null };
            }
            
            const sum = nums.reduce((a, b) => a + b, 0);
            const mean = sum / nums.length;
            const median = nums.length % 2 === 0 
                ? (nums[nums.length / 2 - 1] + nums[nums.length / 2]) / 2 
                : nums[Math.floor(nums.length / 2)];
            const variance = nums.reduce((sum, v) => sum + Math.pow(v - mean, 2), 0) / nums.length;
            const std = Math.sqrt(variance);
            
            return {
                min: nums[0],
                max: nums[nums.length - 1],
                mean: round(mean, 4),
                median: round(median, 4),
                std: round(std, 4)
            };
        }

        return { min: null, max: null, mean: null, median: null, std: null };
    }

    function getDistribution(values, type) {
        if (values.length === 0) return { labels: [], data: [] };

        const valueCounts = {};
        values.forEach(v => {
            const key = String(v);
            valueCounts[key] = (valueCounts[key] || 0) + 1;
        });

        if (type === 'number') {
            return getNumericDistribution(values);
        }

        const sorted = Object.entries(valueCounts)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 20);

        return {
            labels: sorted.map(s => s[0]),
            data: sorted.map(s => s[1])
        };
    }

    function getNumericDistribution(values) {
        const nums = values.map(v => parseFloat(v)).filter(v => !isNaN(v));
        if (nums.length === 0) return { labels: [], data: [] };

        nums.sort((a, b) => a - b);
        const min = nums[0];
        const max = nums[nums.length - 1];
        
        if (min === max) {
            return { labels: [String(min)], data: [nums.length] };
        }

        const binCount = Math.min(20, Math.ceil(Math.sqrt(nums.length)));
        const binSize = (max - min) / binCount;
        
        const bins = new Array(binCount).fill(0);
        const labels = [];
        
        for (let i = 0; i < binCount; i++) {
            const binMin = min + i * binSize;
            const binMax = min + (i + 1) * binSize;
            labels.push(`${round(binMin, 1)} - ${round(binMax, 1)}`);
        }
        
        nums.forEach(v => {
            let idx = Math.floor((v - min) / binSize);
            if (idx >= binCount) idx = binCount - 1;
            if (idx < 0) idx = 0;
            bins[idx]++;
        });

        return { labels, data: bins };
    }

    function findOutliers(values, type) {
        if (type !== 'number' || values.length < 4) {
            return { count: 0, indices: [], bounds: { lower: null, upper: null } };
        }

        const nums = values.map(v => parseFloat(v)).filter(v => !isNaN(v)).sort((a, b) => a - b);
        if (nums.length < 4) {
            return { count: 0, indices: [], bounds: { lower: null, upper: null } };
        }

        const q1 = nums[Math.floor(nums.length * 0.25)];
        const q3 = nums[Math.floor(nums.length * 0.75)];
        const iqr = q3 - q1;
        const lowerBound = q1 - 1.5 * iqr;
        const upperBound = q3 + 1.5 * iqr;

        const outlierIndices = [];
        values.forEach((v, idx) => {
            const num = parseFloat(v);
            if (!isNaN(num) && (num < lowerBound || num > upperBound)) {
                outlierIndices.push(idx);
            }
        });

        return {
            count: outlierIndices.length,
            indices: outlierIndices,
            bounds: { lower: round(lowerBound, 4), upper: round(upperBound, 4) }
        };
    }

    function getMissingSummary(rows, columns) {
        const result = {};
        columns.forEach(col => {
            const missing = rows.filter(r => isEmpty(r[col])).length;
            result[col] = {
                missing,
                total: rows.length,
                ratio: rows.length > 0 ? missing / rows.length : 0
            };
        });
        return result;
    }

    function findDuplicateRows(rows, columns) {
        const seen = new Set();
        const duplicateIndices = [];
        
        rows.forEach((row, idx) => {
            const key = columns.map(col => String(row[col] || '')).join('|||');
            if (seen.has(key)) {
                duplicateIndices.push(idx);
            } else {
                seen.add(key);
            }
        });
        
        return duplicateIndices;
    }

    function round(value, decimals) {
        const factor = Math.pow(10, decimals);
        return Math.round(value * factor) / factor;
    }

    return {
        analyzeColumn,
        analyzeAllColumns,
        isEmpty,
        calculateStats,
        getDistribution,
        findOutliers,
        getMissingSummary,
        findDuplicateRows,
        round
    };
})();
