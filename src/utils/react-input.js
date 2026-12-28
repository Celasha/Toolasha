/**
 * React Input Utility
 * Handles programmatic updates to React-controlled input elements
 *
 * React uses an internal _valueTracker to detect changes. When setting
 * input values programmatically, we must manipulate this tracker to
 * ensure React recognizes the change and updates its state.
 */

/**
 * Set value on a React-controlled input element
 *
 * @param {HTMLInputElement} input - Input element (text, number, etc.)
 * @param {string|number} value - Value to set
 * @param {Object} options - Optional configuration
 * @param {boolean} options.focus - Whether to focus the input after setting (default: true)
 * @param {boolean} options.dispatchInput - Whether to dispatch input event (default: true)
 * @param {boolean} options.dispatchChange - Whether to dispatch change event (default: false)
 */
export function setReactInputValue(input, value, options = {}) {
    const { focus = true, dispatchInput = true, dispatchChange = false } = options;

    if (!input) {
        console.warn('[React Input] No input element provided');
        return;
    }

    const lastValue = input.value;

    input.value = value;

    // This is the critical part: React stores an internal _valueTracker
    // We need to set it to the old value before dispatching the event
    // so React sees the difference and updates its state
    const tracker = input._valueTracker;
    if (tracker) {
        tracker.setValue(lastValue);
    }

    if (dispatchInput) {
        const inputEvent = new Event('input', { bubbles: true });
        inputEvent.simulated = true;
        input.dispatchEvent(inputEvent);
    }

    if (dispatchChange) {
        const changeEvent = new Event('change', { bubbles: true });
        changeEvent.simulated = true;
        input.dispatchEvent(changeEvent);
    }

    if (focus) {
        input.focus();
    }
}

/**
 * Simulate a real user fully retyping an input's value: focus, clear via the native value
 * setter, then type each character with a full keydown/keypress/input(insertText)/keyup event
 * sequence, finishing with an Enter keypress (many numeric inputs only commit on Enter, a
 * distinct code path from blur), 'change', and blur. Some React inputs commit their value to
 * internal state only in response to genuine keystroke-driven input events rather than
 * setReactInputValue's value+_valueTracker trick - that trick can leave the DOM's raw `.value`
 * reading back correctly while React's own controlled state (what a Save handler actually reads)
 * never updates, silently reverting to the old value once React next re-renders. Prefer
 * setReactInputValue for inputs that are confirmed to work with it; reach for this only when that
 * trick is confirmed insufficient.
 * @param {HTMLInputElement} input
 * @param {string|number} value - Final value to type
 */
export function typeIntoReactInput(input, value) {
    if (!input) {
        console.warn('[React Input] No input element provided');
        return;
    }

    const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
    const setValue = (v) => {
        if (nativeSetter) {
            nativeSetter.call(input, v);
        } else {
            input.value = v;
        }
    };

    input.focus();

    // Clear existing content first, mirroring a user selecting-all then deleting before retyping.
    setValue('');
    input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }));

    let typed = '';
    for (const char of String(value)) {
        typed += char;
        input.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: char }));
        input.dispatchEvent(new KeyboardEvent('keypress', { bubbles: true, key: char }));
        setValue(typed);
        input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: char }));
        input.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: char }));
    }

    input.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter', code: 'Enter', keyCode: 13 }));
    input.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: 'Enter', code: 'Enter', keyCode: 13 }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.blur();
}

/**
 * Check if an input element is React-controlled
 * React-controlled inputs have an internal _valueTracker property
 *
 * @param {HTMLInputElement|null|undefined} input - Input element to check
 * @returns {boolean|null|undefined} Whether a tracker exists, or the absent input as supplied
 */
export function isReactControlledInput(input) {
    return input && input._valueTracker !== undefined;
}

/**
 * Set value on a select element (non-React pattern, for completeness)
 *
 * @param {HTMLSelectElement} select - Select element
 * @param {string} value - Value to select
 * @param {boolean} dispatchChange - Whether to dispatch change event (default: true)
 */
export function setSelectValue(select, value, dispatchChange = true) {
    if (!select) {
        console.warn('[React Input] No select element provided');
        return;
    }

    for (let i = 0; i < select.options.length; i++) {
        if (select.options[i].value === value) {
            select.options[i].selected = true;
            break;
        }
    }

    if (dispatchChange) {
        select.dispatchEvent(new Event('change', { bubbles: true }));
    }
}

/**
 * Set checked state on a checkbox/radio input (non-React pattern, for completeness)
 *
 * @param {HTMLInputElement} input - Checkbox or radio input
 * @param {boolean} checked - Checked state
 * @param {boolean} dispatchChange - Whether to dispatch change event (default: true)
 */
export function setCheckboxValue(input, checked, dispatchChange = true) {
    if (!input) {
        console.warn('[React Input] No input element provided');
        return;
    }

    input.checked = checked;

    if (dispatchChange) {
        input.dispatchEvent(new Event('change', { bubbles: true }));
    }
}
