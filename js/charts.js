const ChartRenderer = (function() {
    let mainChart = null;
    const COLORS = [
        'rgba(54, 162, 235, 0.7)',
        'rgba(255, 99, 132, 0.7)',
        'rgba(255, 206, 86, 0.7)',
        'rgba(75, 192, 192, 0.7)',
        'rgba(153, 102, 255, 0.7)',
        'rgba(255, 159, 64, 0.7)',
        'rgba(199, 199, 199, 0.7)',
        'rgba(83, 102, 255, 0.7)'
    ];

    const BORDER_COLORS = [
        'rgba(54, 162, 235, 1)',
        'rgba(255, 99, 132, 1)',
        'rgba(255, 206, 86, 1)',
        'rgba(75, 192, 192, 1)',
        'rgba(153, 102, 255, 1)',
        'rgba(255, 159, 64, 1)',
        'rgba(199, 199, 199, 1)',
        'rgba(83, 102, 255, 1)'
    ];

    function initChart(canvasId) {
        const ctx = document.getElementById(canvasId);
        if (!ctx) return null;
        
        if (mainChart) {
            mainChart.destroy();
        }
        
        mainChart = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: [],
                datasets: [{
                    label: '',
                    data: [],
                    backgroundColor: COLORS[0],
                    borderColor: BORDER_COLORS[0],
                    borderWidth: 1
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        display: false
                    },
                    tooltip: {
                        enabled: true
                    }
                },
                scales: {
                    y: {
                        beginAtZero: true
                    }
                }
            }
        });
        
        return mainChart;
    }

    function renderMissingChart(columns, missingData) {
        if (!mainChart) initChart('mainChart');
        
        const labels = columns;
        const data = columns.map(col => {
            const info = missingData[col];
            return info ? Statistics.round(info.ratio * 100, 2) : 0;
        });
        
        const backgroundColors = data.map(d => 
            d > 50 ? 'rgba(255, 99, 132, 0.7)' :
            d > 20 ? 'rgba(255, 206, 86, 0.7)' :
            'rgba(75, 192, 192, 0.7)'
        );
        
        mainChart.config.type = 'bar';
        mainChart.data.labels = labels;
        mainChart.data.datasets = [{
            label: '缺失率 (%)',
            data: data,
            backgroundColor: backgroundColors,
            borderColor: backgroundColors.map(c => c.replace('0.7', '1')),
            borderWidth: 1
        }];
        mainChart.options.scales = {
            y: {
                beginAtZero: true,
                max: 100,
                ticks: {
                    callback: function(value) {
                        return value + '%';
                    }
                }
            }
        };
        mainChart.options.indexAxis = 'y';
        mainChart.options.plugins = {
            legend: { display: false },
            tooltip: {
                callbacks: {
                    label: function(context) {
                        return '缺失率: ' + context.raw + '%';
                    }
                }
            }
        };
        
        mainChart.update();
    }

    function renderDistributionChart(columnAnalysis) {
        if (!mainChart) initChart('mainChart');
        
        const dist = columnAnalysis.distribution;
        
        if (columnAnalysis.type === 'number') {
            mainChart.config.type = 'bar';
            mainChart.data.labels = dist.labels;
            mainChart.data.datasets = [{
                label: '频数',
                data: dist.data,
                backgroundColor: COLORS[0],
                borderColor: BORDER_COLORS[0],
                borderWidth: 1
            }];
            mainChart.options.indexAxis = 'x';
        } else {
            const colors = dist.labels.map((_, i) => COLORS[i % COLORS.length]);
            mainChart.config.type = 'pie';
            mainChart.data.labels = dist.labels;
            mainChart.data.datasets = [{
                data: dist.data,
                backgroundColor: colors,
                borderColor: colors.map(c => c.replace('0.7', '1')),
                borderWidth: 2
            }];
            mainChart.options.plugins = {
                legend: {
                    display: true,
                    position: 'right'
                }
            };
        }
        
        mainChart.options.scales = columnAnalysis.type === 'number' ? {
            y: { beginAtZero: true }
        } : {};
        
        if (mainChart.config.type === 'pie') {
            delete mainChart.options.scales;
        }
        
        mainChart.update();
    }

    function renderOutlierChart(columnAnalysis) {
        if (!mainChart) initChart('mainChart');
        
        const stats = columnAnalysis.stats;
        const outliers = columnAnalysis.outliers;
        
        if (columnAnalysis.type !== 'number' || !stats.mean) {
            mainChart.data.labels = [];
            mainChart.data.datasets = [];
            mainChart.update();
            return;
        }
        
        const values = [
            stats.min,
            stats.mean - stats.std,
            stats.mean,
            stats.mean + stats.std,
            stats.max
        ];
        const labels = ['最小值', '均值-1σ', '均值', '均值+1σ', '最大值'];
        
        const outlierCount = outliers.count;
        const normalCount = columnAnalysis.total - columnAnalysis.missing - outlierCount;
        
        mainChart.config.type = 'bar';
        mainChart.data.labels = ['正常数据', '异常值'];
        mainChart.data.datasets = [{
            label: '数量',
            data: [normalCount, outlierCount],
            backgroundColor: [
                'rgba(75, 192, 192, 0.7)',
                'rgba(255, 99, 132, 0.7)'
            ],
            borderColor: [
                'rgba(75, 192, 192, 1)',
                'rgba(255, 99, 132, 1)'
            ],
            borderWidth: 1
        }];
        mainChart.options.scales = {
            y: { beginAtZero: true }
        };
        mainChart.options.indexAxis = 'y';
        mainChart.options.plugins = {
            legend: { display: false },
            tooltip: {
                callbacks: {
                    afterBody: function() {
                        if (outliers.bounds.lower !== null) {
                            return [
                                '下界: ' + outliers.bounds.lower,
                                '上界: ' + outliers.bounds.upper
                            ];
                        }
                        return [];
                    }
                }
            }
        };
        
        mainChart.update();
    }

    function renderColumnStats(columnAnalysis) {
        const stats = columnAnalysis.stats;
        const html = `
            <div class="column-stats">
                <div class="stat-row">
                    <span class="stat-label">数据类型</span>
                    <span class="stat-value type-badge type-${columnAnalysis.type}">${getTypeName(columnAnalysis.type)}</span>
                </div>
                <div class="stat-row">
                    <span class="stat-label">总行数</span>
                    <span class="stat-value">${columnAnalysis.total}</span>
                </div>
                <div class="stat-row">
                    <span class="stat-label">缺失值</span>
                    <span class="stat-value ${columnAnalysis.missing > 0 ? 'text-warning' : ''}">
                        ${columnAnalysis.missing} (${Statistics.round(columnAnalysis.missingRatio * 100, 2)}%)
                    </span>
                </div>
                <div class="stat-row">
                    <span class="stat-label">唯一值</span>
                    <span class="stat-value">${columnAnalysis.unique}</span>
                </div>
                ${columnAnalysis.type === 'number' ? `
                    <hr>
                    <div class="stat-row">
                        <span class="stat-label">最小值</span>
                        <span class="stat-value">${stats.min !== null ? stats.min : '-'}</span>
                    </div>
                    <div class="stat-row">
                        <span class="stat-label">最大值</span>
                        <span class="stat-value">${stats.max !== null ? stats.max : '-'}</span>
                    </div>
                    <div class="stat-row">
                        <span class="stat-label">均值</span>
                        <span class="stat-value">${stats.mean !== null ? stats.mean : '-'}</span>
                    </div>
                    <div class="stat-row">
                        <span class="stat-label">中位数</span>
                        <span class="stat-value">${stats.median !== null ? stats.median : '-'}</span>
                    </div>
                    <div class="stat-row">
                        <span class="stat-label">标准差</span>
                        <span class="stat-value">${stats.std !== null ? stats.std : '-'}</span>
                    </div>
                    <hr>
                    <div class="stat-row">
                        <span class="stat-label">异常值</span>
                        <span class="stat-value ${columnAnalysis.outliers.count > 0 ? 'text-danger' : ''}">
                            ${columnAnalysis.outliers.count} 个
                        </span>
                    </div>
                ` : ''}
            </div>
        `;
        return html;
    }

    function getTypeName(type) {
        const names = {
            'string': '文本',
            'number': '数字',
            'date': '日期',
            'boolean': '布尔'
        };
        return names[type] || type;
    }

    function destroy() {
        if (mainChart) {
            mainChart.destroy();
            mainChart = null;
        }
    }

    return {
        initChart,
        renderMissingChart,
        renderDistributionChart,
        renderOutlierChart,
        renderColumnStats,
        getTypeName,
        destroy
    };
})();
