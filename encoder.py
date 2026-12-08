import struct,zlib,hashlib
from pathlib import Path

def indices(n,seed):
    if seed<n:return [seed]
    x=seed or 1
    def rnd():
        nonlocal x
        x^=(x<<13)&0xffffffff;x^=x>>17;x^=(x<<5)&0xffffffff;x&=0xffffffff
        return x
    d=min(n,[2,3,4,8,16][rnd()%5]);s=set()
    while len(s)<d:s.add(rnd()%n)
    return sorted(s)
class Encoder:
    def __init__(self,path,size):
        if Path(path).stat().st_size>100*1024*1024: raise ValueError('File exceeds the 100 MiB limit')
        raw=Path(path).read_bytes(); name=Path(path).name.encode(); compressed=zlib.compress(raw); flag=int(len(compressed)<len(raw)); body=compressed if flag else raw
        self.data=struct.pack('>HB',len(name),flag)+name+hashlib.sha256(raw).digest()+body
        if len(self.data)>100*1024*1024: raise ValueError('Encoded file exceeds 100 MiB')
        self.size=size;self.sid=hashlib.sha256(self.data).digest()[:8];self.blocks=[self.data[i:i+size].ljust(size,b'\0') for i in range(0,len(self.data),size)]
    def packet(self,seq):
        # Bounded generations keep elimination practical on mobile.
        groups=(len(self.blocks)+63)//64;g=seq%groups;seed=seq//groups;blocks=self.blocks[g*64:g*64+64];v=0
        for i in indices(len(blocks),seed):v^=int.from_bytes(blocks[i],'big')
        p=struct.pack('>4s8sIHHI',b'OL01',self.sid,len(self.data),self.size,g,seed)+v.to_bytes(self.size,'big')
        return p+struct.pack('>I',zlib.crc32(p))
