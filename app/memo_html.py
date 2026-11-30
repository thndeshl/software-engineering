"""메모 content(HTML) 정리: 허용 태그만 남기고, 검색용 글자(content_text)를 만든다.

메모는 화면에 HTML로 넣기 때문에 <script>, onclick 같은 속성이 저장되면 안 된다.
허용 태그는 속성 없이 다시 쓰고, 나머지 태그는 지우되 안의 글자는 남긴다.
"""
from html import escape
from html.parser import HTMLParser

# mark: 형광펜 / div·p·br: 줄바꿈 (contenteditable이 Enter로 만듦) / b·i·u·strong·em: 붙여넣기 서식
ALLOWED_TAGS = {"mark", "b", "strong", "i", "em", "u", "br", "div", "p"}
VOID_TAGS = {"br"}
BLOCK_TAGS = {"div", "p", "br"}
# 안의 글자까지 버리는 태그
DROP_CONTENT_TAGS = {"script", "style", "template", "iframe", "object", "noscript", "textarea", "title"}


class _Cleaner(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.html: list[str] = []
        self.text: list[str] = []
        self.open: list[str] = []
        self.drop_depth = 0

    def _newline(self):
        if self.text and not self.text[-1].endswith("\n"):
            self.text.append("\n")

    def handle_starttag(self, tag, attrs):
        if tag in DROP_CONTENT_TAGS:
            self.drop_depth += 1
            return
        if self.drop_depth or tag not in ALLOWED_TAGS:
            return
        if tag in BLOCK_TAGS:
            self._newline()
        if tag in VOID_TAGS:
            self.html.append(f"<{tag}>")
        else:
            self.html.append(f"<{tag}>")
            self.open.append(tag)

    def handle_startendtag(self, tag, attrs):
        if tag in VOID_TAGS:
            self.handle_starttag(tag, attrs)

    def handle_endtag(self, tag):
        if tag in DROP_CONTENT_TAGS:
            self.drop_depth = max(0, self.drop_depth - 1)
            return
        if self.drop_depth or tag not in ALLOWED_TAGS or tag in VOID_TAGS:
            return
        if tag not in self.open:
            return
        # 짝이 안 맞으면 안쪽 태그부터 닫는다
        while self.open:
            t = self.open.pop()
            self.html.append(f"</{t}>")
            if t == tag:
                break
        if tag in BLOCK_TAGS:
            self._newline()

    def handle_data(self, data):
        if self.drop_depth:
            return
        self.html.append(escape(data, quote=False))
        self.text.append(data)

    def result(self) -> tuple[str, str]:
        while self.open:
            self.html.append(f"</{self.open.pop()}>")
        text = "".join(self.text).replace("\xa0", " ").strip()
        return "".join(self.html), text


def clean_memo_html(raw: str) -> tuple[str, str]:
    """(정리된 HTML, 검색용 글자)를 돌려준다."""
    parser = _Cleaner()
    parser.feed(raw or "")
    parser.close()
    return parser.result()
