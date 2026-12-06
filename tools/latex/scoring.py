"""Validate per-exam point rules, using decimal arithmetic for totals."""
from decimal import Decimal, InvalidOperation
from collections import Counter
from converter import ConvertError

DEFAULT_SCORING = {'mc': .25, 'tf': [.1, .25, .5, 1], 'short': .5}

def validate_scoring(raw):
    if not isinstance(raw, dict) or not isinstance(raw.get('tf'), list) or len(raw['tf']) != 4:
        raise ConvertError('Nhập đủ điểm cho cả ba phần.')
    def point(value):
        try:
            if isinstance(value, bool) or not isinstance(value, (int, float, str)):
                raise ValueError()
            d = Decimal(str(value).strip())
            if not d.is_finite() or not 0 <= d <= 1000 or d != d.quantize(Decimal('0.0001')):
                raise ValueError()
            return float(d)
        except (InvalidOperation, ValueError, OverflowError):
            raise ConvertError('Điểm phải từ 0 đến 1000, tối đa 4 chữ số thập phân.')
    result = {'mc': point(raw.get('mc')), 'tf': [point(v) for v in raw['tf']], 'short': point(raw.get('short'))}
    if result['tf'] != sorted(result['tf']):
        raise ConvertError('Điểm đúng/sai phải không giảm khi số ý đúng tăng.')
    return result

def scoring_info(questions, raw):
    rule = validate_scoring(raw)
    counts = Counter(q['kind'] for q in questions)
    parts = {k: Decimal(str(v)) * counts[k] for k,v in [('mc',rule['mc']),('tf',rule['tf'][3]),('short',rule['short'])]}
    total = sum(parts.values(), Decimal(0))
    return rule, {'parts': {k: float(v) for k,v in parts.items()}, 'total': float(total), 'isTen': total == Decimal(10)}
