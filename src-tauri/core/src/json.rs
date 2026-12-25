//! Reading answers and files that can't be trusted. Nothing here assumes a value is there or is the right kind.

use serde_json::Value;

/// What is at a path such as "/price/finalMoney/0", or Null.
pub fn at<'a>(value: &'a Value, path: &str) -> &'a Value {
    value.pointer(path).unwrap_or(&Value::Null)
}

pub fn list<'a>(value: &'a Value, path: &str) -> &'a [Value] {
    at(value, path).as_array().map_or(&[], Vec::as_slice)
}

/// Text that isn't blank, without spaces around it.
pub fn text(value: &Value, path: &str) -> Option<String> {
    words(at(value, path))
}

pub fn words(value: &Value) -> Option<String> {
    value.as_str().map(str::trim).filter(|text| !text.is_empty()).map(str::to_owned)
}

/// A number, or text that is only a number.
pub fn number(value: &Value) -> Option<f64> {
    match value {
        Value::Number(number) => number.as_f64(),
        Value::String(text) => text.trim().parse().ok(),
        _ => None,
    }
    .filter(|number| number.is_finite())
}

/// A whole number from 0 up, or None if it isn't one.
pub fn whole(value: &Value) -> Option<u64> {
    const LARGEST: u64 = (1 << 53) - 1;
    let number = value.as_f64()?;
    (number.fract() == 0.0 && number >= 0.0 && number <= LARGEST as f64).then_some(number as u64)
}
