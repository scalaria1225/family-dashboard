#!/usr/bin/env python3
"""index.html <style> 안의 따뜻한 크림 중성색을 겨울 블루-그레이 톤으로 바꾼다.
아이별 포인트 색(예현 노랑 · 예서 분홍)과 상태색(초록·빨강)은 그대로 둔다."""
import re

PATH = 'index.html'
src = open(PATH, encoding='utf-8').read()

start = src.index('<style>')
end = src.index('</style>')
css = src[start:end]

MAP = {
    # 배경·카드·글자
    '#FFF9EF': '#F3F4EE',
    '#FFFDF8': '#FDFEFC',
    '#FFFDFB': '#FDFEFC',
    '#FFFDF9': '#FDFEFD',
    '#FFFDF7': '#FCFEFD',
    '#4A3A2E': '#33454E',
    '#3B2C21': '#22323A',
    '#9C8A78': '#5E727C',
    '#B2A28E': '#6E8089',
    '#B3A18C': '#77898F',
    '#B5A492': '#7C8E96',
    '#4F3D2F': '#2F4149',
    '#4E3C2D': '#2F4149',
    '#5C4A3B': '#3C4E57',
    '#57432F': '#33454E',
    '#7A695A': '#52656E',
    '#8A7A67': '#5A6D76',
    '#8A7663': '#5A6D76',
    '#A3937F': '#6F828A',
    '#A2865F': '#566A72',
    '#B4A28E': '#72848C',
    # 선
    '#F2E5D3': 'rgba(150,176,186,.38)',
    '#F8EEE0': 'rgba(150,176,186,.24)',
    '#F0E4D2': '#D5E2E4',
    '#F2E7D7': '#D8E4E6',
    '#EBD9BF': '#C9DADD',
    '#F3E2C8': '#CBDDE0',
    '#EFE0CB': '#C9D9DC',
    '#E6D6BF': '#C6D5D9',
    '#F0C88A': '#8FB3BD',
    # 면
    '#FFFCF6': '#FBFDFD',
    '#FFFCF4': '#FAFDFC',
    '#FFFBF4': '#F6FAF9',
    '#FFFBF0': '#F4F9F8',
    '#FFF8EC': '#F3F8F7',
    '#FFF8ED': '#F4F9F8',
    '#FFFAF2': '#F8FCFB',
    '#FFF7E8': '#F1F7F6',
    '#FFF6E9': '#EAF0F0',
    '#FFF3E2': '#EAF2F2',
    '#FBF4E9': '#F4F9F8',
    '#F5EBDD': '#E3EBEC',
    '#FCE0A8': '#CFE3E8',
    '#F6E7C9': '#D3E2E4',
    '#F6E7D2': '#D6E4E6',
    '#8FA695': '#7E949B',
}

counts = {}
for old, new in MAP.items():
    n = len(re.findall(re.escape(old), css, flags=re.I))
    if n:
        counts[old] = n
        css = re.sub(re.escape(old), new, css, flags=re.I)
    else:
        counts[old] = 0

src = src[:start] + css + src[end:]
open(PATH, 'w', encoding='utf-8').write(src)
for k, v in counts.items():
    print(v, k)
