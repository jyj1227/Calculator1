import { GoogleGenAI } from "@google/genai";

document.addEventListener('DOMContentLoaded', () => {
    // --- STATE MANAGEMENT ---
    let currentExpression = '';
    let isRad = false; // false = DEG, true = RAD
    let activeCalculator = 'general'; // 'general' or 'scientific'

    // --- DOM ELEMENT SELECTORS ---
    const tabLinks = document.querySelectorAll('.tab-link');
    const tabContents = document.querySelectorAll('.tab-content');
    const generalKeypad = document.querySelector('#general .keypad');
    const sciKeypad = document.querySelector('#scientific .keypad');
    const genResultEl = document.getElementById('general-result') as HTMLInputElement;
    const genExprEl = document.getElementById('general-expression');
    const sciResultEl = document.getElementById('sci-result') as HTMLInputElement;
    const sciExprEl = document.getElementById('sci-expression');
    const notificationEl = document.getElementById('notification');
    const loaderEl = document.getElementById('loader');
    
    // --- THEME/UI COMPONENTS ---
    const themeToggle = document.getElementById('theme-toggle') as HTMLInputElement;
    const helpBtn = document.getElementById('help-btn');
    const modal = document.getElementById('modal');
    const modalCloseBtn = document.getElementById('modal-close-btn');
    const degRadToggle = document.getElementById('deg-rad-toggle') as HTMLInputElement;

    // --- UNIT CONVERTER ELEMENTS ---
    const categorySelect = document.getElementById('category-select') as HTMLSelectElement;
    const fromUnitSelect = document.getElementById('from-unit') as HTMLSelectElement;
    const toUnitSelect = document.getElementById('to-unit') as HTMLSelectElement;
    const fromInput = document.getElementById('from-input') as HTMLInputElement;
    const toOutput = document.getElementById('to-output');
    const showFormulaCheckbox = document.getElementById('show-formula-checkbox') as HTMLInputElement;
    const formulaDisplay = document.getElementById('formula-display');
    const sliderContainer = document.getElementById('slider-container');
    const tempSlider = document.getElementById('temp-slider') as HTMLInputElement;
    const sliderMin = document.getElementById('slider-min');
    const sliderMax = document.getElementById('slider-max');
    const popoverEl = document.getElementById('popover');

    // --- NOTIFICATION HANDLER ---
    const showNotification = (message: string) => {
        if(!notificationEl) return;
        notificationEl.textContent = message;
        notificationEl.classList.add('show');
        setTimeout(() => {
            notificationEl.classList.remove('show');
        }, 3000);
    };

    // --- LOADER HANDLER ---
    const showLoader = (duration: number) => {
        if(!loaderEl) return;
        loaderEl.classList.remove('hidden');
        setTimeout(() => {
            loaderEl.classList.add('hidden');
        }, duration);
    };

    // --- CALCULATOR CORE LOGIC ---
    const updateDisplay = () => {
        const resultEl = activeCalculator === 'general' ? genResultEl : sciResultEl;
        const exprEl = activeCalculator === 'general' ? genExprEl : sciExprEl;
        if(resultEl && exprEl) {
            exprEl.textContent = currentExpression.replace(/\*/g, '×').replace(/\//g, '÷');
        }
    };
    
    const calculate = () => {
        if (currentExpression === '') return '0';
        try {
            let expr = currentExpression
                .replace(/%/g, '/100')
                .replace(/\^/g, '**')
                // Handle trig functions with deg/rad conversion
                .replace(/sin\(([^)]+)\)/g, (_, angle) => `Math.sin(${isRad ? angle : `(${angle}*Math.PI/180)`})`)
                .replace(/cos\(([^)]+)\)/g, (_, angle) => `Math.cos(${isRad ? angle : `(${angle}*Math.PI/180)`})`)
                .replace(/tan\(([^)]+)\)/g, (_, angle) => `Math.tan(${isRad ? angle : `(${angle}*Math.PI/180)`})`)
                .replace(/log\(([^)]+)\)/g, 'Math.log10($1)')
                .replace(/ln\(([^)]+)\)/g, 'Math.log($1)')
                .replace(/sqrt\(([^)]+)\)/g, 'Math.sqrt($1)');
            
            // eslint-disable-next-line no-eval
            let result = eval(expr);

            if (typeof result !== 'number' || !isFinite(result)) {
                showNotification('잘못된 계산식입니다.');
                return 'Error';
            }
            return result.toString();
        } catch (error) {
            showNotification('오류가 발생했습니다.');
            return 'Error';
        }
    };

    const handleKeyPress = (key: string) => {
        if (key === '=') {
            if (activeCalculator === 'scientific') showLoader(200);
            const result = calculate();
            const resultEl = activeCalculator === 'general' ? genResultEl : sciResultEl;
            if(resultEl) resultEl.value = result;
            currentExpression = result === 'Error' ? '' : result;
        } else if (key === 'AC') {
            currentExpression = '';
            const resultEl = activeCalculator === 'general' ? genResultEl : sciResultEl;
            if(resultEl) resultEl.value = '0';
        } else if (key === 'C') {
            currentExpression = currentExpression.slice(0, -1);
        } else if (key === '^2') {
             currentExpression += '^2';
        } else {
            currentExpression += key;
        }
        updateDisplay();
    };

    // --- UNIT CONVERSION LOGIC ---
    const units = {
        length: { name: '길이', base: 'm', formulas: { m:1, km:1000, cm:0.01, mm:0.001, mi:1609.34, ft:0.3048, in:0.0254 } },
        weight: { name: '무게', base: 'kg', formulas: { kg:1, g:0.001, mg:0.000001, t:1000, lb:0.453592, oz:0.0283495 } },
        temperature: { 
            name: '온도', 
            base: 'c', 
            formulas: {
                c: { toBase: (v:number) => v, fromBase: (v:number) => v },
                f: { toBase: (v:number) => (v - 32) * 5/9, fromBase: (v:number) => (v * 9/5) + 32 },
                k: { toBase: (v:number) => v - 273.15, fromBase: (v:number) => v + 273.15 }
            } 
        }
    };
    type UnitCategory = keyof typeof units;

    const populateUnits = () => {
        const category = categorySelect.value as UnitCategory;
        const unitData = units[category];
        
        fromUnitSelect.innerHTML = '';
        toUnitSelect.innerHTML = '';

        const unitKeys = Object.keys(unitData.formulas);
        unitKeys.forEach(unit => {
            fromUnitSelect.add(new Option(unit, unit));
            toUnitSelect.add(new Option(unit, unit));
        });
        fromUnitSelect.value = unitKeys[0];
        toUnitSelect.value = unitKeys[1] || unitKeys[0];
        
        sliderContainer.classList.toggle('hidden', category !== 'temperature');
        updateConversion();
    };
    
    const updateConversion = (source: 'input' | 'slider' = 'input') => {
        const category = categorySelect.value as UnitCategory;
        const fromUnit = fromUnitSelect.value;
        const toUnit = toUnitSelect.value;
        const unitData = units[category];
        const fromValue = parseFloat(fromInput.value);

        if (isNaN(fromValue)) {
            toOutput.textContent = '';
            return;
        }

        let result;
        if (category === 'temperature') {
            const tempFormulas = unitData.formulas as any;
            const baseValue = tempFormulas[fromUnit].toBase(fromValue);
            result = tempFormulas[toUnit].fromBase(baseValue);
            
            if (source === 'input') {
                updateSlider(fromValue);
            }
        } else {
            const lengthFormulas = unitData.formulas as Record<string, number>;
            const baseValue = fromValue * lengthFormulas[fromUnit];
            result = baseValue / lengthFormulas[toUnit];
        }

        toOutput.textContent = result.toFixed(4);
        updateFormula();
    };

    const updateSlider = (inputValue: number) => {
        const fromUnit = fromUnitSelect.value;
        let min = -50, max = 150; // Default for Celsius
        if (fromUnit === 'f') { min = -58; max = 302; }
        if (fromUnit === 'k') { min = 223.15; max = 423.15; }
        
        tempSlider.min = min.toString();
        tempSlider.max = max.toString();
        sliderMin.textContent = min.toString();
        sliderMax.textContent = max.toString();
        tempSlider.value = inputValue.toString();
    };

    const updateFormula = () => {
         if (!showFormulaCheckbox.checked) {
            formulaDisplay.classList.add('hidden');
            return;
        }
        formulaDisplay.classList.remove('hidden');
        const category = categorySelect.value as UnitCategory;
        const from = fromUnitSelect.value;
        const to = toUnitSelect.value;
        
        let formula = '';
        if (category === 'temperature') {
            if (from === 'c' && to === 'f') formula = '°F = (°C × 9/5) + 32';
            else if (from === 'f' && to === 'c') formula = '°C = (°F - 32) × 5/9';
            else formula = '변환 공식을 확인하세요.';
        } else {
            const unitData = units[category];
            const lengthFormulas = unitData.formulas as Record<string, number>;
            const ratio = lengthFormulas[from] / lengthFormulas[to];
            formula = `1 ${from} = ${ratio.toPrecision(5)} ${to}`;
        }
        formulaDisplay.textContent = formula;
    };


    // --- EVENT LISTENERS ---
    tabLinks.forEach(tab => {
        tab.addEventListener('click', () => {
            const target = tab.getAttribute('data-tab');
            if(!target) return;

            tabLinks.forEach(t => t.classList.remove('active'));
            tabContents.forEach(c => c.classList.remove('active'));

            tab.classList.add('active');
            document.getElementById(target)?.classList.add('active');
        });
    });

    generalKeypad?.addEventListener('click', e => {
        const target = e.target as HTMLElement;
        if(target.tagName === 'BUTTON') {
            activeCalculator = 'general';
            handleKeyPress(target.dataset.key || '');
        }
    });

    sciKeypad?.addEventListener('click', e => {
        const target = e.target as HTMLElement;
        if(target.tagName === 'BUTTON') {
            activeCalculator = 'scientific';
            handleKeyPress(target.dataset.key || '');
        }
    });

    themeToggle?.addEventListener('change', () => {
        document.documentElement.setAttribute('data-theme', themeToggle.checked ? 'dark' : 'light');
    });

    helpBtn?.addEventListener('click', () => modal?.classList.remove('hidden'));
    modalCloseBtn?.addEventListener('click', () => modal?.classList.add('hidden'));
    modal?.addEventListener('click', (e) => {
        if (e.target === modal) modal.classList.add('hidden');
    });

    degRadToggle?.addEventListener('change', () => {
        isRad = degRadToggle.checked;
    });

    // Unit Converter Listeners
    categorySelect?.addEventListener('change', populateUnits);
    // FIX: Wrapped `updateConversion` in an arrow function to prevent passing the `Event` object as an argument, which caused a type error.
    fromUnitSelect?.addEventListener('change', () => updateConversion());
    // FIX: Wrapped `updateConversion` in an arrow function to prevent passing the `Event` object as an argument, which caused a type error.
    toUnitSelect?.addEventListener('change', () => updateConversion());
    fromInput?.addEventListener('input', () => updateConversion('input'));
    showFormulaCheckbox?.addEventListener('change', updateFormula);
    tempSlider?.addEventListener('input', () => {
        fromInput.value = tempSlider.value;
        updateConversion('slider');
    });

    toOutput.addEventListener('click', (e) => {
        const category = categorySelect.value as UnitCategory;
        if (category === 'temperature' || toOutput.textContent === '') {
            return; // Popover for non-temp units for now
        }
        const unitData = units[category];
        const currentToUnit = toUnitSelect.value;
        const fromVal = parseFloat(fromInput.value);
        const fromUnit = fromUnitSelect.value;
        
        const lengthFormulas = unitData.formulas as Record<string, number>;
        const baseValue = fromVal * lengthFormulas[fromUnit];
        
        let popoverContent = '<ul>';
        Object.keys(lengthFormulas).forEach(unit => {
            if (unit !== currentToUnit && unit !== fromUnit) {
                const convertedValue = (baseValue / lengthFormulas[unit]).toPrecision(4);
                popoverContent += `<li><strong>${convertedValue}</strong> ${unit}</li>`;
            }
        });
        popoverContent += '</ul>';

        if (popoverContent !== '<ul></ul>') {
            popoverEl.innerHTML = popoverContent;
            const rect = toOutput.getBoundingClientRect();
            popoverEl.style.top = `${rect.bottom + 5}px`;
            popoverEl.style.left = `${rect.left}px`;
            popoverEl.classList.remove('hidden');
        }
    });

    document.addEventListener('click', (e) => {
        if (!toOutput.contains(e.target as Node) && !popoverEl.contains(e.target as Node)) {
            popoverEl.classList.add('hidden');
        }
    });

    // --- INITIALIZATION ---
    Object.keys(units).forEach(cat => {
        categorySelect.add(new Option(units[cat as UnitCategory].name, cat));
    });
    populateUnits();
});
