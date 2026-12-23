import torch

# The networks are tiny. More threads would spend their time waiting for each other.
torch.set_num_threads(1)
