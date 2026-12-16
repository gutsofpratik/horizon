class ReasoningStream:
    """Separate native thought delimiters from answer/JSON, including split tokens."""
    def __init__(self,active=False):
        self.active=active
        self.buffer=''
        self.at_start=active
    def feed(self,text,final=False):
        self.buffer+=text;reasoning='';answer=''
        if self.active:
            if self.at_start:
                opening='<think>'
                if not final and len(self.buffer)<len(opening) and opening.startswith(self.buffer):
                    return {'reasoning':'','content':''}
                if self.buffer.startswith(opening):
                    self.buffer=self.buffer[len(opening):]
                self.at_start=False
            marker='</think>';index=self.buffer.find(marker)
            if index>=0:reasoning=self.buffer[:index];self.buffer=self.buffer[index+len(marker):];self.active=False
            else:
                hold=0
                if not final:
                    for size in range(1,min(len(marker),len(self.buffer))+1):
                        if self.buffer.endswith(marker[:size]):hold=size
                split=len(self.buffer)-hold;reasoning=self.buffer[:split];self.buffer=self.buffer[split:]
        if not self.active:answer=self.buffer;self.buffer=''
        return {'reasoning':reasoning,'content':answer}


class InklingStream:
    """Route Inkling 2's streamed thinking and final-answer channels."""
    answer_marker='<|content_text|>'
    markers={
        '<|message_model|>':None,
        '<|content_thinking|>':True,
        answer_marker:False,
        '<|end_message|>':False,
        '<|content_model_end_sampling|>':False,
    }

    def __init__(self):
        self.active=False
        self.buffer=''

    def feed(self,text):
        self.buffer+=text
        parts={'reasoning':'','content':''}
        while self.buffer:
            hits=[(i,marker) for marker in self.markers if (i:=self.buffer.find(marker))>=0]
            channel='reasoning' if self.active else 'content'
            if hits:
                index,marker=min(hits)
                parts[channel]+=self.buffer[:index]
                self.buffer=self.buffer[index+len(marker):]
                if self.markers[marker] is not None:self.active=self.markers[marker]
                continue
            hold=max((length for marker in self.markers for length in range(1,len(marker))
                      if self.buffer.endswith(marker[:length])),default=0)
            split=len(self.buffer)-hold
            parts[channel]+=self.buffer[:split]
            self.buffer=self.buffer[split:]
            break
        return parts
