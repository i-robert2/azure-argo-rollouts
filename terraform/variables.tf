variable "subscription_id" {
  type    = string
  default = "d5e040e6-7342-40d6-acec-25f9a41d060a"
}

variable "region" {
  type    = string
  default = "swedencentral"
}

variable "region_short" {
  type    = string
  default = "sdc"
}

variable "environment" {
  type    = string
  default = "dev"
}

variable "instance" {
  type    = string
  default = "001"
}

variable "vm_size" {
  type    = string
  default = "Standard_B2s_v2"
}

variable "node_count" {
  type    = number
  default = 2
}

variable "owner" {
  type    = string
  default = "i-robert2"
}

variable "cost_center" {
  type    = string
  default = "platform-eng"
}
